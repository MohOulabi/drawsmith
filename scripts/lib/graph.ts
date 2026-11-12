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
     built-ins. With `exact`, `allow` names import specifiers rather than
     packages: `@drawsmith/react` then allows that entry and none of its
     subpaths, and an item ending in `/*` allows every subpath under it. */
  selfContained: {
    folder: string;
    allow: string[];
    exact?: boolean;
    reason: string;
  }[];
  /* Folders that must never import the listed packages (subpaths
     included), tests included. */
  forbidden: { folder: string; imports: string[]; reason: string }[];
  /* Entry points, by source file, and what each must never reach through
     its imports, followed from file to file: folders or files (relative to
     the root) and packages by name. */
  entries?: { entry: string; mustNotReach: string[]; reason: string }[];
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

function checkPackage(
  root: string,
  pkg: Workspace,
  apps: Set<string>
): GraphProblem[] {
  const name = pkg.manifest.name ?? pkg.path;
  const problems: GraphProblem[] = [];
  const appsDir = resolve(root, 'apps');

  for (const file of sourceFiles(join(pkg.dir, 'src'))) {
    const shown = shownPath(root, file);
    const allowed = declared(pkg.manifest, TEST.test(shown));
    for (const specifier of importsOf(readFileSync(file, 'utf8'))) {
      const target = packageName(specifier);
      if (specifier.startsWith('.') || specifier.startsWith('/')) {
        if (inside(appsDir, resolve(dirname(file), specifier))) {
          problems.push({
            pkg: name,
            file: shown,
            message: `imports "${specifier}", which is inside apps/`,
          });
        }
        continue;
      }
      if (target && apps.has(target)) {
        problems.push({
          pkg: name,
          file: shown,
          message: `imports "${specifier}", which is an app`,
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

/* Whether a self-contained module's rule allows an import: by package
   name, or with `exact` by the specifier itself or a `/*` pattern. */
function allows(
  rule: ModuleBoundaries['selfContained'][number],
  specifier: string,
  target: string
): boolean {
  if (!rule.exact) return rule.allow.includes(target);
  return rule.allow.some(item =>
    item.endsWith('/*')
      ? specifier.startsWith(item.slice(0, -1))
      : item === specifier
  );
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
      if (allows(rule, specifier, target)) continue;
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
    for (const specifier of importsOf(readFileSync(file, 'utf8'))) {
      if (!specifier.startsWith('.')) {
        const name = packageName(specifier);
        if (name && rule.mustNotReach.includes(name)) {
          problems.push({
            pkg: rule.entry,
            file: shown,
            message: `reaches the package ${name} through "${specifier}" (${rule.reason})`,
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
  return data;
}

export function checkGraph(
  root: string,
  boundaries: ModuleBoundaries = { selfContained: [], forbidden: [] }
): GraphResult {
  const packages = listPackages(root);
  const apps = new Set(
    listWorkspaces(root)
      .filter(w => w.path.startsWith('apps/') && w.manifest.name)
      .map(w => w.manifest.name ?? '')
  );
  const problems = packages.flatMap(pkg => checkPackage(root, pkg, apps));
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
  const files = packages.reduce(
    (count, pkg) => count + sourceFiles(join(pkg.dir, 'src')).length,
    0
  );
  return { packages: packages.length, files, problems, applied, skipped };
}
