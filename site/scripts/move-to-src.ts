// Moves a folder example written as a Next.js App Router app into the
// shape of a React app made with Vite, where it can be moved as it is: its
// one page becomes `src/App.tsx`, the files beside it and the folders
// beside `app/` (`lib/`) move under `src/`,
// every relative import between them is written again, and every place in
// the site that names its files by path is changed to the new paths (its
// entry, which gains `host: 'vite'`, the imports of the examples' index
// and live wrappers, and `<Lines file>` on the pages). The code is not
// otherwise changed: Tailwind classes and `'use client'` lines stay.
//
// It refuses an example whose code needs Next.js or a server, and says
// why: a route, Next.js's own configuration, an import of `next/*` or of
// Node, a page that reads before it renders, a root layout or a stylesheet
// (whose lines go to `src/main.tsx` by hand), more than one page, or none.
//
//   bun scripts/move-to-src.ts            what it could move, and why not
//   bun scripts/move-to-src.ts <name>...  move those examples
//
// Run from `site/`. It moves files with `git mv`, so their history stays.
// After a move, run the type-check, `bun scripts/check-vite-leads.ts
// <name>` and the site's build.

import { spawnSync } from 'node:child_process';
import {
  existsSync,
  readdirSync,
  readFileSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join, posix, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

// Read from the module's address, so the tests can import it under Node.
const HERE = fileURLToPath(new URL('..', import.meta.url));
const EXAMPLES = join(HERE, 'examples');
const CONTENT = join(HERE, 'content', 'docs');

/** The files that hold the entries of the examples, and the wrappers
 *  that import their files. */
function entryFiles(): string[] {
  return readdirSync(EXAMPLES)
    .filter(f => /\.(ts|tsx)$/.test(f))
    .map(f => join(EXAMPLES, f));
}

/** Every file under a folder, by its path inside it, with `/`. */
function filesUnder(dir: string, base = dir): string[] {
  return readdirSync(dir).flatMap(name => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return filesUnder(path, base);
    return [relative(base, path).split('\\').join('/')];
  });
}

/** The specifiers a file imports from, with where each stands. */
function importsIn(text: string): { spec: string; at: number }[] {
  return [
    ...text.matchAll(
      /(?:\bfrom\s+|\bimport\s+|\bimport\(\s*)(['"])([^'"]+)\1/g
    ),
  ].map(m => ({
    spec: m[2] ?? '',
    at: (m.index ?? 0) + m[0].lastIndexOf(m[2] ?? ''),
  }));
}

/** What keeps an example from being moved as it is, in words, or none. */
function refusal(name: string, files: string[]): string | undefined {
  const dir = join(EXAMPLES, name);
  if (files.some(f => f.startsWith('src/'))) return 'is already under src/';
  if (!files.some(f => f.startsWith('app/'))) return 'has no app/ folder';
  // Files at the top of the folder are an app's own configuration. Folders
  // beside app/ (lib/, workflow/) move under src/ as they are.
  const outside = files.filter(f => !f.includes('/'));
  if (outside.some(f => /^next\.config\./.test(f)))
    return 'configures Next.js (next.config.ts)';
  if (outside.some(f => /^mdx-components\./.test(f)))
    return 'configures MDX for Next.js';
  if (outside.length)
    return `has files at the top of its folder: ${outside.join(', ')}`;
  const shown = files.filter(f => f.startsWith('public/'));
  if (shown.length) return `has files served as they are (public/)`;
  const routes = files.filter(f => /(^|\/)route\.tsx?$/.test(f));
  if (routes.length) return `has a route (${routes.join(', ')})`;
  const layouts = files.filter(f => /(^|\/)layout\.tsx$/.test(f));
  if (layouts.length)
    return `has a layout (${layouts.join(', ')}), whose stylesheets go to src/main.tsx by hand`;
  const sheets = files.filter(f => f.endsWith('.css'));
  if (sheets.length) return `has a stylesheet (${sheets.join(', ')})`;
  for (const file of files.filter(f => /\.(tsx?|jsx?)$/.test(f))) {
    const text = readFileSync(join(dir, file), 'utf8');
    const next = importsIn(text).find(i => /^next(\/|$)/.test(i.spec));
    if (next) return `${file} imports ${next.spec}`;
    const node = importsIn(text).find(i => /^node:/.test(i.spec));
    if (node) return `${file} imports ${node.spec}, which runs on a server`;
    if (/^\s*['"]use server['"]/m.test(text))
      return `${file} holds a server action`;
    if (/process\.env/.test(text)) return `${file} reads process.env`;
  }
  const pages = files.filter(f => /(^|\/)page\.tsx$/.test(f));
  if (pages.length > 1) return `has ${pages.length} pages`;
  const page = pages[0];
  if (!page) return 'has no page to become src/App.tsx';
  const text = readFileSync(join(dir, page), 'utf8');
  if (/export\s+default\s+async\b/.test(text) || /\bawait\b/.test(text))
    return `${page} reads before it renders`;
  if (
    /export\s+(const|async function|function)\s+(metadata|generateMetadata|dynamic|revalidate|generateStaticParams)\b/.test(
      text
    )
  )
    return `${page} sets options of a Next.js page`;
  if (!/export\s+default\s+function\s+\w+/.test(text))
    return `${page} has no default function to name App`;
  return undefined;
}

/** Where each file of an example goes: the page to `src/App.tsx`, files
 *  in the page's folder to `src/` beside it, the rest of `app/` and the
 *  folders beside it (`lib/`) under `src/` by their place there. */
function moves(files: string[]): Map<string, string> {
  const page = files.find(f => /(^|\/)page\.tsx$/.test(f)) as string;
  const pageDir = posix.dirname(page);
  const out = new Map<string, string>();
  for (const file of files) {
    if (file === page) out.set(file, 'src/App.tsx');
    else if (file.startsWith(`${pageDir}/`))
      out.set(file, `src/${file.slice(pageDir.length + 1)}`);
    else if (file.startsWith('app/')) out.set(file, `src/${file.slice(4)}`);
    else out.set(file, `src/${file}`);
  }
  return out;
}

/** The file of the example a relative specifier names, if any. */
function targetOf(
  from: string,
  spec: string,
  files: string[]
): string | undefined {
  const base = posix.normalize(posix.join(posix.dirname(from), spec));
  return [
    base,
    `${base}.tsx`,
    `${base}.ts`,
    `${base}/index.tsx`,
    `${base}/index.ts`,
  ].find(f => files.includes(f));
}

/** A file's text with its relative imports pointed at the files' new
 *  places, and the page's default function named App. */
function rewritten(
  file: string,
  text: string,
  files: string[],
  to: Map<string, string>
): string {
  const now = to.get(file) as string;
  let out = text;
  for (const { spec, at } of importsIn(text).reverse()) {
    if (!spec.startsWith('.')) continue;
    const target = targetOf(file, spec, files);
    if (!target) continue;
    const moved = to.get(target) as string;
    const keepsExtension =
      /\.[a-z]+$/.test(spec) &&
      spec.endsWith(target.slice(target.lastIndexOf('.')));
    let next = posix.relative(posix.dirname(now), moved);
    if (!keepsExtension) next = next.replace(/\.(tsx|ts)$/, '');
    if (!next.startsWith('.')) next = `./${next}`;
    out = `${out.slice(0, at)}${next}${out.slice(at + spec.length)}`;
  }
  if (now === 'src/App.tsx')
    out = out.replace(
      /export\s+default\s+function\s+\w+/,
      'export default function App'
    );
  return out;
}

/** A path without the extension of code, as an import names it. */
function bare(path: string): string {
  return path.replace(/\.(tsx|ts)$/, '');
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** The items of a list written on one line, split at its own commas. */
function itemsOf(list: string): string[] {
  const items: string[] = [];
  let depth = 0;
  let quote = '';
  let from = 0;
  for (let i = 0; i < list.length; i++) {
    const c = list[i];
    if (quote) {
      if (c === '\\') i++;
      else if (c === quote) quote = '';
    } else if (c === "'" || c === '"' || c === '`') quote = c;
    else if (c === '{' || c === '[') depth++;
    else if (c === '}' || c === ']') depth--;
    else if (c === ',' && depth === 0) {
      items.push(list.slice(from, i));
      from = i + 1;
    }
  }
  items.push(list.slice(from));
  return items.map(item => item.trim()).filter(Boolean);
}

/** An example's entry, the lines between its name and its closing brace,
 *  with its files at their new places: `src/App.tsx` first and tagged
 *  changed, once, `host: 'vite'` added, and `runs` in the browser. */
export function movedEntry(entry: string, to: Map<string, string>): string {
  let block = entry;
  for (const [from, now] of to)
    block = block.replaceAll(`'${from}'`, `'${now}'`);
  // A list of files on one line is first written one file to a line, so
  // the page's own place in it is found and taken out like any other.
  block = block.replace(
    /\n {4}files: \[([^\n]*)\],/,
    (_m, list: string) =>
      `\n    files: [${itemsOf(list)
        .map(item => `\n      ${item},`)
        .join('')}\n    ],`
  );
  // App is the lead, so it is the first tab, and a reader's Vite app
  // has one already.
  block = block.replace(
    /\n {6}(?:\{ path: 'src\/App\.tsx'[^}]*\}|'src\/App\.tsx'),/,
    ''
  );
  block = block.replace(
    /(\n {4}files: \[)/,
    "$1\n      { path: 'src/App.tsx', tag: 'changed' },"
  );
  // What was read on the server before is read in the page now.
  block = block.replace(
    /\n {4}runs: '[^']*',/,
    "\n    runs: 'in the browser',"
  );
  if (!/\n {4}host:/.test(`\n${block}`))
    block = block.replace(/^( {4}title: [^\n]*\n)/, "$1    host: 'vite',\n");
  const apps = block.split("'src/App.tsx'").length - 1;
  if (apps !== 1)
    throw new Error(
      `the entry would list src/App.tsx ${apps} times, written in a way this script does not read`
    );
  return block;
}

/** Changes the places in the site that name an example's files by path:
 *  imports in the examples' own modules, its entry (which gains
 *  `host: 'vite'`), and `<Lines>` on the pages. Says what it changed and
 *  what else names the old paths, for a hand to look at. */
function repoint(name: string, to: Map<string, string>): string[] {
  const said: string[] = [];
  for (const file of entryFiles()) {
    let text = readFileSync(file, 'utf8');
    const before = text;
    for (const [from, now] of to) {
      // An import such as './type-sequence-edit/app/edit/page'.
      text = text.replace(
        new RegExp(
          `(['"/])${escapeRegExp(`${name}/${bare(from)}`)}(\\.tsx?|)(?=['"])`,
          'g'
        ),
        (_m, lead: string, ext: string) => `${lead}${name}/${bare(now)}${ext}`
      );
    }
    // The entry: its block, from its name to the next entry at its depth.
    const head = new RegExp(
      `\\n  ('${escapeRegExp(name)}'|${escapeRegExp(name)}): \\{\\n`
    );
    const found = head.exec(text);
    if (found) {
      const start = found.index + found[0].length;
      const end = text.indexOf('\n  },', start);
      const block = movedEntry(text.slice(start, end), to);
      text = text.slice(0, start) + block + text.slice(end);
    }
    if (text !== before) {
      writeFileSync(file, text);
      said.push(`changed ${relative(HERE, file)}`);
    }
  }
  for (const file of filesUnder(CONTENT).filter(f => f.endsWith('.mdx'))) {
    const path = join(CONTENT, file);
    const before = readFileSync(path, 'utf8');
    const text = before.replace(
      new RegExp(`<Lines\\b[^>]*\\bexample='${escapeRegExp(name)}'[^>]*>`, 'g'),
      tag => {
        let out = tag;
        for (const [from, now] of to)
          out = out.replace(`file='${from}'`, `file='${now}'`);
        return out;
      }
    );
    if (text !== before) {
      writeFileSync(path, text);
      said.push(`changed content/docs/${file}`);
    }
  }
  // Anything else that still names an old path, such as a check that
  // opens a tab by its name, is left for a hand.
  const grep = spawnSync(
    'git',
    [
      'grep',
      '-n',
      '-F',
      ...[...to.keys()].flatMap(from => ['-e', from]),
      '--',
      'scripts',
      '../scripts',
      'gallery',
    ],
    { cwd: HERE, encoding: 'utf8' }
  );
  for (const line of grep.stdout.split('\n').filter(Boolean))
    if (line.includes(name)) said.push(`look at ${line}`);
  return said;
}

/** Moves one example. Throws when it cannot. */
function move(name: string): string[] {
  const dir = join(EXAMPLES, name);
  if (!existsSync(dir)) throw new Error(`no example folder ${name}`);
  const files = filesUnder(dir);
  const why = refusal(name, files);
  if (why) throw new Error(`${name} ${why}`);
  const to = moves(files);
  const targets = [...to.values()];
  const twice = targets.filter((t, i) => targets.indexOf(t) !== i);
  if (twice.length)
    throw new Error(`${name}: two files would move to ${twice.join(', ')}`);
  const texts = new Map(
    files.map(f => [f, readFileSync(join(dir, f), 'utf8')] as const)
  );
  for (const [from, now] of to) {
    spawnSync('mkdir', ['-p', dirname(join(dir, now))]);
    const mv = spawnSync('git', ['mv', from, now], { cwd: dir });
    if (mv.status !== 0)
      throw new Error(`git mv ${from} ${now}: ${mv.stderr.toString()}`);
  }
  for (const [from, now] of to)
    if (/\.(tsx?|jsx?)$/.test(from))
      writeFileSync(
        join(dir, now),
        rewritten(from, texts.get(from) as string, files, to)
      );
  // Folders the move left empty.
  spawnSync('find', [dir, '-type', 'd', '-empty', '-delete']);
  return [
    ...[...to].map(([from, now]) => `${from} → ${now}`),
    ...repoint(name, to),
  ];
}

function main(): void {
  const asked = process.argv.slice(2).filter(a => !a.startsWith('-'));
  if (asked.length) {
    for (const name of asked) {
      console.log(`${name}:`);
      for (const line of move(name)) console.log(`  ${line}`);
    }
    return;
  }
  const folders = readdirSync(EXAMPLES).filter(name =>
    statSync(join(EXAMPLES, name)).isDirectory()
  );
  const can: string[] = [];
  const cannot = new Map<string, string[]>();
  for (const name of folders.sort()) {
    const why = refusal(name, filesUnder(join(EXAMPLES, name)));
    if (!why) {
      can.push(name);
      continue;
    }
    const kind = why
      .replace(/^\S+ imports next\/\S+$/, 'imports next/*')
      .replace(/^\S+ imports node:\S+.*$/, 'imports Node')
      .replace(/^\S+ (reads before it renders)$/, '$1')
      .replace(/ \(.*\)/, '')
      .replace(/^(has files at the top of its folder).*$/, '$1')
      .replace(/^has \d+ pages$/, 'has more than one page');
    cannot.set(kind, [...(cannot.get(kind) ?? []), name]);
  }
  console.log(
    `${can.length} of ${folders.length} example folders can be moved as they are:`
  );
  console.log(`  ${can.join(', ')}`);
  console.log('The rest, by what stops them:');
  for (const [kind, names] of [...cannot].sort(
    (a, b) => b[1].length - a[1].length
  ))
    console.log(`  ${names.length} ${kind}: ${names.join(', ')}`);
}

if (import.meta.main) main();
