/* The TypeScript blocks of the READMEs, type-checked as a reader would
   write them in a project of their own: each block is a module of its own,
   importing the packages by their published names from their built `dist`.

   A block may lean on names the reader already has (a document, an SVG
   string). An HTML comment straight above the fence gives them, and is
   not shown where the README is read:

     <!-- check: import type { DiagramDoc } from '@drawsmith/core'; declare const doc: DiagramDoc; -->

   `<!-- check: skip <reason> -->` leaves a block out, for one that is a
   fragment of a file of another tool (a bundler's config, say).

   `<!-- check: excerpt <file> ... -->` marks a block that quotes an
   example's own source, named relative to the README: it is not compiled
   alone, and each of its lines is held to a line of one of those files,
   so the quote cannot drift from the code. A line `// ...` stands for
   lines left out. */
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import ts from 'typescript';

export const ROOT: string = join(import.meta.dirname, '..', '..');

/** One fenced TypeScript block of a README. */
export interface ReadmeBlock {
  /** The README, relative to the repository's root. */
  file: string;
  /** The line of the opening fence, counted from 1. */
  line: number;
  lang: 'ts' | 'tsx';
  code: string;
  /** What the comment above it gives, or null. */
  given: string | null;
  /** Why it is left out, when it is. */
  skip: string | null;
  /** The files it quotes, relative to the README, when it is an excerpt. */
  excerpt: readonly string[] | null;
}

/** Every README a package, the registry or an example publishes. */
export function readmeFiles(): string[] {
  const under = (dir: string) =>
    readdirSync(join(ROOT, dir), { withFileTypes: true })
      .filter(entry => entry.isDirectory())
      .map(entry => join(dir, entry.name, 'README.md'))
      .filter(path => {
        try {
          readFileSync(join(ROOT, path));
          return true;
        } catch {
          return false;
        }
      });
  return [
    'README.md',
    ...under('packages'),
    'registry/README.md',
    ...under('examples'),
  ].sort();
}

const FENCE = /^(`{3,})(\w*)/;
const CHECK = /^<!--\s*check:\s*([\s\S]*?)\s*-->$/;

/** The TypeScript blocks of one README's text. */
export function readmeBlocks(file: string, text: string): ReadmeBlock[] {
  const lines = text.split('\n');
  const blocks: ReadmeBlock[] = [];
  for (let i = 0; i < lines.length; i++) {
    const open = FENCE.exec(lines[i] ?? '');
    if (!open) continue;
    const [, ticks = '```', lang = ''] = open;
    let end = i + 1;
    while (end < lines.length && !(lines[end] ?? '').startsWith(ticks)) end++;
    if (lang === 'ts' || lang === 'tsx') {
      const above = CHECK.exec((lines[i - 1] ?? '').trim());
      const said = above?.[1] ?? null;
      const skip = said?.startsWith('skip') ? said.slice(4).trim() : null;
      const excerpt = said?.startsWith('excerpt ')
        ? said.slice(8).trim().split(/\s+/)
        : null;
      blocks.push({
        file,
        line: i + 1,
        lang,
        code: lines.slice(i + 1, end).join('\n'),
        given: skip === null && excerpt === null ? said : null,
        skip,
        excerpt,
      });
    }
    i = end;
  }
  return blocks;
}

/** Every TypeScript block of every README. */
export function allReadmeBlocks(): ReadmeBlock[] {
  return readmeFiles().flatMap(file =>
    readmeBlocks(file, readFileSync(join(ROOT, file), 'utf8'))
  );
}

/* The blocks are put in the site's folder, whose node_modules link every
   package the READMEs import, so each resolves as it does in a project
   that installed it. A name the site does not have is looked for from the
   README's own folder, for a package's own dependencies. The registry's
   files are reached as a host reaches them once copied, under
   `@/components/lineweight/`. */
const HOME = join(ROOT, 'site', '.readme-code');

const OPTIONS: ts.CompilerOptions = {
  target: ts.ScriptTarget.ES2023,
  lib: ['lib.es2023.d.ts', 'lib.dom.d.ts', 'lib.dom.iterable.d.ts'],
  module: ts.ModuleKind.ESNext,
  moduleResolution: ts.ModuleResolutionKind.Bundler,
  jsx: ts.JsxEmit.ReactJSX,
  strict: true,
  skipLibCheck: true,
  noEmit: true,
  allowArbitraryExtensions: true,
  resolveJsonModule: true,
  types: ['node'],
  typeRoots: [join(ROOT, 'site', 'node_modules', '@types')],
  baseUrl: ROOT,
  paths: {
    '@/components/lineweight/*': ['registry/src/components/*'],
    '@/*': ['registry/src/*'],
    '*.svg?raw': [join(HOME, 'raw.d.ts')],
  },
};

/** The modules a block is written as, by file name. */
function modulesOf(blocks: ReadmeBlock[]): Map<string, ReadmeBlock> {
  const modules = new Map<string, ReadmeBlock>();
  blocks.forEach((block, n) => {
    const name = `${block.file.replace(/[^\w]+/g, '-')}-${block.line}-${n}`;
    modules.set(join(HOME, `${name}.${block.lang}`), block);
  });
  return modules;
}

/** A block's module text: what is given, then the block, as a module. */
function moduleText(block: ReadmeBlock): string {
  return `${block.given ?? ''}\n${block.code}\nexport {};\n`;
}

/** A problem the type check found, at its README line. */
export interface ReadmeProblem {
  file: string;
  line: number;
  message: string;
}

/** Type-check the blocks given, and say what does not compile. */
export function checkReadmeBlocks(blocks: ReadmeBlock[]): ReadmeProblem[] {
  const checked = blocks.filter(
    block => block.skip === null && block.excerpt === null
  );
  const modules = modulesOf(checked);
  const raw = join(HOME, 'raw.d.ts');
  const extra = new Map<string, string>([
    ...[...modules].map(([path, block]) => [path, moduleText(block)] as const),
    [raw, 'declare const text: string;\nexport default text;\n'],
  ]);
  const host = ts.createCompilerHost(OPTIONS);
  const read = host.readFile.bind(host);
  const exists = host.fileExists.bind(host);
  const source = host.getSourceFile.bind(host);
  host.readFile = path => extra.get(path) ?? read(path);
  host.fileExists = path => extra.has(path) || exists(path);
  host.getSourceFile = (path, language, ...rest) => {
    const text = extra.get(path);
    return text === undefined
      ? source(path, language, ...rest)
      : ts.createSourceFile(path, text, language, true);
  };
  host.resolveModuleNameLiterals = (literals, containing, _redirect, options) =>
    literals.map(literal => {
      const block = modules.get(containing);
      const from = block
        ? [containing, join(ROOT, dirname(block.file), 'x.ts')]
        : [];
      for (const place of from) {
        const found = ts.resolveModuleName(literal.text, place, options, host);
        if (found.resolvedModule) return found;
      }
      return ts.resolveModuleName(literal.text, containing, options, host);
    });
  const program = ts.createProgram([...modules.keys()], OPTIONS, host);
  const problems: ReadmeProblem[] = [];
  for (const diagnostic of ts.getPreEmitDiagnostics(program)) {
    const path = diagnostic.file?.fileName;
    const block = path === undefined ? undefined : modules.get(path);
    const message = ts.flattenDiagnosticMessageText(
      diagnostic.messageText,
      '\n'
    );
    if (!block || diagnostic.start === undefined || !diagnostic.file) {
      problems.push({
        file: path ? relative(ROOT, path) : '(options)',
        line: 0,
        message,
      });
      continue;
    }
    const at = diagnostic.file.getLineAndCharacterOfPosition(diagnostic.start);
    // The module starts with the given names on one line, then the block.
    const givenLines = (block.given ?? '').split('\n').length;
    const inBlock = at.line - givenLines;
    problems.push({
      file: block.file,
      line: inBlock < 0 ? block.line - 1 : block.line + 1 + inBlock,
      message,
    });
  }
  return problems;
}

/** The lines of an excerpt that none of the files it quotes holds. */
export function unquotedLines(block: ReadmeBlock): ReadmeProblem[] {
  if (!block.excerpt) return [];
  const held = new Set(
    block.excerpt.flatMap(path =>
      readFileSync(join(ROOT, dirname(block.file), path), 'utf8')
        .split('\n')
        .map(line => line.trim())
    )
  );
  return block.code.split('\n').flatMap((line, at) => {
    const quoted = line.trim();
    if (quoted === '' || quoted === '// ...' || held.has(quoted)) return [];
    return [
      {
        file: block.file,
        line: block.line + 1 + at,
        message: `not in ${block.excerpt?.join(' or ')}: ${quoted}`,
      },
    ];
  });
}
