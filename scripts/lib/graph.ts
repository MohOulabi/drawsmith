import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { builtinModules } from 'node:module';
import { dirname, join, relative, resolve, sep } from 'node:path';
import ts from 'typescript';
import {
  listPackages,
  listWorkspaces,
  type Manifest,
  type Workspace,
} from './workspace';

/* The folder-level rules, as scripts/module-boundaries.json states them.
   Folders are relative to the repository root. A rule whose folder does not
   exist yet is skipped, and applies from the moment the folder appears. */
export interface ModuleBoundaries {
  /* Modules that import nothing from outside their own folder: no relative
     path that leaves it, and no package (Drawsmith's or anyone's, Node
     built-ins included) unless it is on the module's `allow` list. Test
     files may also import the owning package's devDependencies and Node
     built-ins. */
  selfContained: {
    folder: string;
    allow: string[];
    reason: string;
  }[];
  /* Folders that must never import the listed packages (subpaths
     included), tests included. */
  forbidden: { folder: string; imports: string[]; reason: string }[];
  /* Entry points, by source file, and what each must never reach through
     its imports, followed from file to file: folders or files (relative to
     the root) and packages by name. */
  entries?: { entry: string; mustNotReach: string[]; reason: string }[];
  /* Folders outside packages/ that reach Drawsmith's packages only as a
     stranger would: by the entry names a package's `exports` publishes, and
     never by a relative path into packages/, except the files `except`
     names (relative to the root, without the extension), each with its
     reason. A `*` in a folder stands for every folder at that level. That
     each import is declared is the `declared` rule's to say. */
  published?: {
    folder: string;
    reason: string;
    except?: { path: string; reason: string }[];
  }[];
  /* Folders outside packages/ whose every bare import (a Drawsmith package
     or anyone's) must be declared in the package.json of the workspace that
     holds them. Such folders resolve the workspace packages and much else
     from the root install, so an undeclared import works here and fails in
     a host's copy or a fresh install. A `*` in a folder stands for every
     folder at that level. Node's and Bun's built-ins and the folder's own
     path aliases (its tsconfig's `paths`) are not packages. `shown` names
     packages the folder's files are only shown importing: files a reader
     copies into an app of another framework, which nothing here runs. */
  declared?: {
    folder: string;
    reason: string;
    shown?: { package: string; reason: string }[];
  }[];
}

const SOURCE = /\.(?:[cm]?[jt]sx?)$/;
const TEST = /(?:\.(?:test|spec)\.[cm]?[jt]sx?$)|(?:^|\/)__tests__\//;

export interface GraphProblem {
  pkg: string;
  file?: string;
  message: string;
}

export interface GraphResult {
  packages: number;
  files: number;
  problems: GraphProblem[];
  /* Folder rules that were checked, and those skipped because their folder
     does not exist yet. */
  applied: string[];
  skipped: string[];
}

function sourceFiles(dir: string): string[] {
  if (!existsSync(dir)) return [];
  const files: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name !== 'node_modules') files.push(...sourceFiles(path));
    } else if (SOURCE.test(entry.name) && !entry.name.endsWith('.d.ts')) {
      files.push(path);
    }
  }
  return files;
}

/* Every module specifier a file imports, re-exports, requires or loads with
   import(), as TypeScript's own pre-processor sees them. Comments and strings
   that merely look like imports are ignored. */
export function importsOf(source: string): string[] {
  const info = ts.preProcessFile(source, true, true);
  return info.importedFiles.map(file => file.fileName);
}

/* The specifiers of `importsOf` that bring code with them: a whole
   `import type` or `export type` declaration, and a type written as
   `import('x').Name`, are left out, since they are erased from the built
   code and cost a page nothing. An import that names only types inline
   (`import { type A } from`) still counts: under `verbatimModuleSyntax` it
   stays in the output as an import of the module. What an entry may not
   reach is judged by these, so a type may be published from an entry
   whose code never loads the module that declares it. */
export function runtimeImportsOf(source: string): string[] {
  const file = ts.createSourceFile('x.ts', source, ts.ScriptTarget.Latest);
  const erased = new Set<number>();
  const visit = (node: ts.Node): void => {
    if (
      (ts.isImportDeclaration(node) && node.importClause?.isTypeOnly) ||
      (ts.isExportDeclaration(node) && node.isTypeOnly)
    )
      erased.add(node.moduleSpecifier?.getStart(file) ?? -1);
    else if (ts.isImportTypeNode(node))
      erased.add(node.argument.getStart(file));
    ts.forEachChild(node, visit);
  };
  visit(file);
  const info = ts.preProcessFile(source, true, true);
  return info.importedFiles
    .filter(f => !erased.has(f.pos))
    .map(f => f.fileName);
}

/* `@drawsmith/core/schema` -> `@drawsmith/core`; `./x` -> undefined. */
export function packageName(specifier: string): string | undefined {
  if (specifier.startsWith('.') || specifier.startsWith('/')) return undefined;
  if (specifier.startsWith('node:')) return undefined;
  const parts = specifier.split('/');
  return specifier.startsWith('@') ? parts.slice(0, 2).join('/') : parts[0];
}

/* `node:fs` and the bare names of Node built-ins (`fs`, `path/posix`). */
function isBuiltin(specifier: string): boolean {
  return (
    specifier.startsWith('node:') ||
    builtinModules.includes(specifier.split('/')[0] ?? '')
  );
}

function declared(manifest: Manifest, includeDev: boolean): Set<string> {
  return new Set([
    ...Object.keys(manifest.dependencies ?? {}),
    ...Object.keys(manifest.peerDependencies ?? {}),
    ...Object.keys(manifest.optionalDependencies ?? {}),
    ...(includeDev ? Object.keys(manifest.devDependencies ?? {}) : []),
  ]);
}

function shownPath(root: string, file: string): string {
  return relative(root, file).split(sep).join('/');
}

function inside(folder: string, path: string): boolean {
  return path === folder || path.startsWith(folder + sep);
}

/* Workspaces that sit beside the packages and that no package may import,
   by path or by name: the apps, and the registry of interface components,
   which is copied into a host's project and never shipped by a package. */
const OUTSIDE: { folder: string; is: string }[] = [
  { folder: 'apps', is: 'an app' },
  { folder: 'registry', is: 'the registry' },
];

function checkPackage(
  root: string,
  pkg: Workspace,
  outside: Map<string, string>
): GraphProblem[] {
  const name = pkg.manifest.name ?? pkg.path;
  const problems: GraphProblem[] = [];

  for (const file of sourceFiles(join(pkg.dir, 'src'))) {
    const shown = shownPath(root, file);
    const allowed = declared(pkg.manifest, TEST.test(shown));
    for (const specifier of importsOf(readFileSync(file, 'utf8'))) {
      const target = packageName(specifier);
      if (specifier.startsWith('.') || specifier.startsWith('/')) {
        const path = resolve(dirname(file), specifier);
        const hit = OUTSIDE.find(o => inside(resolve(root, o.folder), path));
        if (hit) {
          problems.push({
            pkg: name,
            file: shown,
            message: `imports "${specifier}", which is inside ${hit.folder}/`,
          });
        }
        continue;
      }
      const is = target ? outside.get(target) : undefined;
      if (is) {
        problems.push({
          pkg: name,
          file: shown,
          message: `imports "${specifier}", which is ${is}`,
        });
        continue;
      }
      if (target?.startsWith('@drawsmith/') && target !== name) {
        if (!allowed.has(target)) {
          problems.push({
            pkg: name,
            file: shown,
            message: `imports "${specifier}" but ${target} is not declared in its package.json`,
          });
        }
      }
    }
  }
  return problems;
}

/* The package that owns a folder, for its name and devDependencies. */
function owner(packages: Workspace[], dir: string): Workspace | undefined {
  return packages.find(pkg => inside(pkg.dir, dir));
}

function checkSelfContained(
  root: string,
  packages: Workspace[],
  rule: ModuleBoundaries['selfContained'][number]
): GraphProblem[] {
  const dir = resolve(root, rule.folder);
  const pkg = owner(packages, dir);
  const label = `${rule.folder}/`;
  const devDependencies = Object.keys(pkg?.manifest.devDependencies ?? {});
  const problems: GraphProblem[] = [];
  for (const file of sourceFiles(dir)) {
    const shown = shownPath(root, file);
    const isTest = TEST.test(shown);
    for (const specifier of importsOf(readFileSync(file, 'utf8'))) {
      if (specifier.startsWith('.') || specifier.startsWith('/')) {
        if (!inside(dir, resolve(dirname(file), specifier))) {
          problems.push({
            pkg: label,
            file: shown,
            message: `is a self-contained module but imports "${specifier}", which is outside its folder`,
          });
        }
        continue;
      }
      const builtin = isBuiltin(specifier);
      const target = builtin ? specifier : (packageName(specifier) ?? '');
      if (rule.allow.includes(target)) continue;
      if (isTest && (builtin || devDependencies.includes(target))) continue;
      problems.push({
        pkg: label,
        file: shown,
        message:
          `is a self-contained module but imports "${specifier}"` +
          (rule.allow.length
            ? ` (it may import only ${rule.allow.join(', ')})`
            : ' (it may import nothing outside its folder)'),
      });
    }
  }
  return problems;
}

function checkForbidden(
  root: string,
  rule: ModuleBoundaries['forbidden'][number]
): GraphProblem[] {
  const dir = resolve(root, rule.folder);
  const problems: GraphProblem[] = [];
  for (const file of sourceFiles(dir)) {
    const shown = shownPath(root, file);
    for (const specifier of importsOf(readFileSync(file, 'utf8'))) {
      const banned = rule.imports.find(
        name => specifier === name || specifier.startsWith(`${name}/`)
      );
      if (banned) {
        problems.push({
          pkg: `${rule.folder}/`,
          file: shown,
          message: `must not import ${banned} but imports "${specifier}" (${rule.reason})`,
        });
      }
    }
  }
  return problems;
}

/* The source file a relative import names, the way a bundler finds it. */
function resolveRelative(from: string, specifier: string): string | undefined {
  const base = resolve(dirname(from), specifier);
  const candidates = [
    base,
    `${base}.ts`,
    `${base}.tsx`,
    join(base, 'index.ts'),
    join(base, 'index.tsx'),
  ];
  return candidates.find(
    candidate => existsSync(candidate) && statSync(candidate).isFile()
  );
}

function checkEntry(
  root: string,
  rule: NonNullable<ModuleBoundaries['entries']>[number]
): GraphProblem[] {
  const entry = resolve(root, rule.entry);
  const banned = rule.mustNotReach.map(item => ({
    item,
    path: resolve(root, item),
  }));
  const problems: GraphProblem[] = [];
  const seen = new Set<string>([entry]);
  const queue: string[] = [entry];
  for (let file = queue.shift(); file; file = queue.shift()) {
    const shown = shownPath(root, file);
    for (const specifier of runtimeImportsOf(readFileSync(file, 'utf8'))) {
      if (!specifier.startsWith('.')) {
        const name = packageName(specifier);
        if (name && rule.mustNotReach.includes(name)) {
          problems.push({
            pkg: rule.entry,
            file: shown,
            message: `reaches the package ${name} through "${specifier}" (${rule.reason})`,
          });
        } else if (rule.mustNotReach.includes(specifier)) {
          // An entry of a package named whole, as `@drawsmith/dom/overlay/draw`.
          problems.push({
            pkg: rule.entry,
            file: shown,
            message: `reaches the entry ${specifier} (${rule.reason})`,
          });
        }
        continue;
      }
      const target = resolveRelative(file, specifier);
      if (!target || seen.has(target)) continue;
      seen.add(target);
      const hit = banned.find(b => inside(b.path, target));
      if (hit) {
        problems.push({
          pkg: rule.entry,
          file: shown,
          message: `reaches ${shownPath(root, target)}, which is under ${hit.item} (${rule.reason})`,
        });
        continue;
      }
      queue.push(target);
    }
  }
  return problems;
}

/* Whether a package's `exports` publishes the subpath `sub` (`.` for the
   package itself), with `*` in a key standing for any part of a path. */
function publishes(manifest: Manifest, sub: string): boolean {
  const exports = manifest.exports;
  if (typeof exports !== 'object' || exports === null) return sub === '.';
  return Object.keys(exports).some(key => {
    if (!key.includes('*')) return key === sub;
    const [head, tail] = key.split('*') as [string, string];
    return (
      sub.startsWith(head) &&
      sub.endsWith(tail) &&
      sub.length > head.length + tail.length
    );
  });
}

function checkPublished(
  root: string,
  workspaces: Workspace[],
  rule: NonNullable<ModuleBoundaries['published']>[number],
  folder: string
): GraphProblem[] {
  const dir = resolve(root, folder);
  const label = `${folder}/`;
  const excepted = new Set((rule.except ?? []).map(e => resolve(root, e.path)));
  const packagesDir = resolve(root, 'packages');
  const byName = new Map(
    workspaces
      .filter(w => w.path.startsWith('packages/') && w.manifest.name)
      .map(w => [w.manifest.name ?? '', w])
  );
  const problems: GraphProblem[] = [];
  for (const file of sourceFiles(dir)) {
    const shown = shownPath(root, file);
    for (const specifier of importsOf(readFileSync(file, 'utf8'))) {
      if (specifier.startsWith('.') || specifier.startsWith('/')) {
        const target = resolve(dirname(file), specifier);
        if (excepted.has(target.replace(SOURCE, ''))) continue;
        if (inside(packagesDir, target)) {
          problems.push({
            pkg: label,
            file: shown,
            message: `imports "${specifier}", which is inside packages/ (${rule.reason})`,
          });
        }
        continue;
      }
      const target = packageName(specifier) ?? '';
      const pkg = byName.get(target);
      if (!pkg) continue;
      const sub =
        specifier === target ? '.' : `.${specifier.slice(target.length)}`;
      if (!publishes(pkg.manifest, sub)) {
        problems.push({
          pkg: label,
          file: shown,
          message: `imports "${specifier}", which ${target} does not publish (${rule.reason})`,
        });
      }
    }
  }
  return problems;
}

/* Every existing folder a rule's folder names, relative to the root: a `*`
   part stands for each folder at that level, so `examples`, `*`, `src`
   gives `examples/<name>/src` for each example. */
export function expandFolder(root: string, folder: string): string[] {
  let found = [''];
  for (const part of folder.split('/')) {
    found = found.flatMap(base => {
      if (part !== '*') return [base ? `${base}/${part}` : part];
      const dir = resolve(root, base);
      if (!existsSync(dir)) return [];
      return readdirSync(dir, { withFileTypes: true })
        .filter(e => e.isDirectory() && e.name !== 'node_modules')
        .map(e => (base ? `${base}/${e.name}` : e.name))
        .sort();
    });
  }
  return found.filter(f => existsSync(resolve(root, f)));
}

/* The `paths` keys of a workspace's tsconfig.json, as prefixes (`@/*` ->
   `@/`), which name its own files and not packages. */
function aliases(dir: string): string[] {
  const file = join(dir, 'tsconfig.json');
  if (!existsSync(file)) return [];
  const read = ts.parseConfigFileTextToJson(file, readFileSync(file, 'utf8'));
  const paths = (
    read.config as { compilerOptions?: { paths?: Record<string, unknown> } }
  )?.compilerOptions?.paths;
  return Object.keys(paths ?? {}).map(key => key.replace(/\*$/, ''));
}

function checkDeclared(
  root: string,
  workspaces: Workspace[],
  folder: string,
  onlyShown: ReadonlySet<string> = new Set()
): GraphProblem[] {
  const dir = resolve(root, folder);
  const label = `${folder}/`;
  // The innermost workspace that holds the folder.
  const home = workspaces
    .filter(w => inside(w.dir, dir))
    .sort((a, b) => b.dir.length - a.dir.length)[0];
  if (!home) return [{ pkg: label, message: 'is not inside any workspace' }];
  const allowed = declared(home.manifest, true);
  const own = aliases(home.dir);
  const problems: GraphProblem[] = [];
  for (const file of sourceFiles(dir)) {
    const shown = shownPath(root, file);
    for (const specifier of importsOf(readFileSync(file, 'utf8'))) {
      if (specifier.startsWith('.') || specifier.startsWith('/')) continue;
      if (isBuiltin(specifier) || specifier === 'bun') continue;
      if (specifier.startsWith('bun:')) continue;
      if (own.some(prefix => specifier.startsWith(prefix))) continue;
      const target = packageName(specifier);
      if (!target || target === home.manifest.name || allowed.has(target))
        continue;
      if (onlyShown.has(target)) continue;
      // A package that is types only is declared under its `@types` name.
      if (allowed.has(`@types/${target}`)) continue;
      problems.push({
        pkg: label,
        file: shown,
        message: `imports "${specifier}" but ${target} is not declared in ${home.path}/package.json`,
      });
    }
  }
  return problems;
}

export function readBoundaries(path: string): ModuleBoundaries {
  const data = JSON.parse(readFileSync(path, 'utf8')) as ModuleBoundaries;
  for (const rule of [...data.selfContained, ...data.forbidden]) {
    if (!rule.reason?.trim()) {
      throw new Error(`boundary rule for ${rule.folder} has no reason`);
    }
    if (rule.folder.endsWith('/') || rule.folder.startsWith('/')) {
      throw new Error(
        `boundary rule folder "${rule.folder}" must be relative to the root, without a trailing slash`
      );
    }
  }
  for (const rule of data.entries ?? []) {
    if (!rule.reason?.trim()) {
      throw new Error(`boundary rule for ${rule.entry} has no reason`);
    }
  }
  for (const rule of [...(data.published ?? []), ...(data.declared ?? [])]) {
    if (!rule.reason?.trim()) {
      throw new Error(`boundary rule for ${rule.folder} has no reason`);
    }
  }
  for (const rule of data.published ?? [])
    for (const exception of rule.except ?? [])
      if (!exception.reason?.trim())
        throw new Error(
          `exception ${exception.path} to ${rule.folder} has no reason`
        );
  return data;
}

export function checkGraph(
  root: string,
  boundaries: ModuleBoundaries = { selfContained: [], forbidden: [] }
): GraphResult {
  const packages = listPackages(root);
  const workspaces = listWorkspaces(root);
  const outside = new Map<string, string>();
  for (const w of workspaces) {
    const kind = OUTSIDE.find(
      o => w.path === o.folder || w.path.startsWith(`${o.folder}/`)
    );
    if (kind && w.manifest.name) outside.set(w.manifest.name, kind.is);
  }
  const problems = packages.flatMap(pkg => checkPackage(root, pkg, outside));
  const applied: string[] = [];
  const skipped: string[] = [];
  for (const rule of boundaries.selfContained) {
    if (!existsSync(resolve(root, rule.folder))) {
      skipped.push(rule.folder);
      continue;
    }
    applied.push(rule.folder);
    problems.push(...checkSelfContained(root, packages, rule));
  }
  for (const rule of boundaries.forbidden) {
    if (!existsSync(resolve(root, rule.folder))) {
      skipped.push(rule.folder);
      continue;
    }
    applied.push(rule.folder);
    problems.push(...checkForbidden(root, rule));
  }
  for (const rule of boundaries.entries ?? []) {
    if (!existsSync(resolve(root, rule.entry))) {
      skipped.push(rule.entry);
      continue;
    }
    applied.push(rule.entry);
    problems.push(...checkEntry(root, rule));
  }
  for (const rule of boundaries.published ?? []) {
    const folders = expandFolder(root, rule.folder);
    if (folders.length === 0) {
      skipped.push(rule.folder);
      continue;
    }
    applied.push(rule.folder);
    for (const folder of folders)
      problems.push(...checkPublished(root, workspaces, rule, folder));
  }
  for (const rule of boundaries.declared ?? []) {
    const folders = expandFolder(root, rule.folder);
    if (folders.length === 0) {
      skipped.push(rule.folder);
      continue;
    }
    applied.push(rule.folder);
    const onlyShown = new Set((rule.shown ?? []).map(s => s.package));
    for (const folder of folders)
      problems.push(...checkDeclared(root, workspaces, folder, onlyShown));
  }
  const files = packages.reduce(
    (count, pkg) => count + sourceFiles(join(pkg.dir, 'src')).length,
    0
  );
  return { packages: packages.length, files, problems, applied, skipped };
}
