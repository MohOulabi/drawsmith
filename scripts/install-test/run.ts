/* Install test. Packs every package exactly as it would be published, then
   installs the tarballs with npm and with Bun into fresh projects in a
   temporary folder outside the repository, and uses them there as someone
   who found them on the registry would:

   - node   a plain Node script that calls renderDiagram and writes an SVG,
            once as an ES module and once as CommonJS
   - vite   a Vite and React app that draws a <Diagram> and an editor,
            built with `vite build`
   - next   a Next.js App Router app that draws on the server and in a
            client component, built with `next build`
   - cli    `npx drawsmith render` on a Mermaid file, to SVG and to PNG
   - types  `tsc --noEmit` importing every public entry of every package,
            under moduleResolution bundler and node16

   Before any of that each tarball is read on its own: no workspace version
   left in its manifest, a README and a licence, every relative link in the
   README naming a file in the tarball, a file behind every export and bin,
   and every package its built code imports declared as a dependency, a peer
   or an optional dependency.

   It needs the network: npm and Bun fetch React, Vite, Next.js, TypeScript
   and the packages' own third-party dependencies from the public registry.
   Nothing is published. Build first (`bun run build`).

   Usage: bun scripts/install-test/run.ts [--keep] [--dir <parent folder>]
            [--with npm,bun] [--only node,vite,next,cli,types] */
import {
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { builtinModules } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join, posix, relative, resolve } from 'node:path';
import { argument, listPackages, readManifest } from '../lib/workspace';

const ROOT = resolve(import.meta.dir, '../..');
const KEEP = process.argv.includes('--keep');
const PARENT = resolve(argument('dir') ?? tmpdir());
const MANAGERS = (argument('with') ?? 'npm,bun').split(',') as Manager[];
const CASES = (argument('only') ?? 'node,vite,next,cli,types').split(',');
const LIMIT_MS = 40 * 60_000;

type Manager = 'npm' | 'bun';

/* The third-party versions a newcomer installs beside ours: the ones the
   repository's own examples build and test with. */
const VITE = readManifest(join(ROOT, 'examples/react-vite')).devDependencies;
const VITE_APP = readManifest(join(ROOT, 'examples/react-vite')).dependencies;
const NEXT = readManifest(join(ROOT, 'examples/next-app')).dependencies;
const NEXT_DEV = readManifest(join(ROOT, 'examples/next-app')).devDependencies;
const TOOLS = readManifest(ROOT).devDependencies;

const MERMAID =
  'flowchart LR\n  a[Start] --> b{Choose}\n  b -- yes --> c[Done]\n';

if (resolve(PARENT).startsWith(ROOT)) {
  console.error('The test folder must be outside the repository.');
  process.exit(2);
}

interface Ran {
  code: number;
  out: string;
}

/** Runs a command to its end, or until `ms` has passed. */
function run(cmd: string[], cwd: string, ms = 300_000): Ran {
  const proc = Bun.spawnSync(cmd, {
    cwd,
    stdout: 'pipe',
    stderr: 'pipe',
    timeout: ms,
    env: {
      PATH: process.env.PATH,
      HOME: process.env.HOME,
      TMPDIR: process.env.TMPDIR,
      npm_config_update_notifier: 'false',
      npm_config_fund: 'false',
      npm_config_audit: 'false',
      NEXT_TELEMETRY_DISABLED: '1',
      DO_NOT_TRACK: '1',
      CI: '1',
    },
  });
  return {
    code: proc.exitCode ?? 1,
    out: proc.stdout.toString() + proc.stderr.toString(),
  };
}

/** The last lines that say something, for a failure's detail. */
function tail(text: string, n = 12): string {
  return text
    .split('\n')
    .filter(line => line.trim())
    .slice(-n)
    .join('\n      ');
}

interface Row {
  what: string;
  how: string;
  ok: boolean;
  detail: string;
}
const rows: Row[] = [];

function report(what: string, how: string, ok: boolean, detail = ''): void {
  rows.push({ what, how, ok, detail });
  console.log(
    `${ok ? 'ok  ' : 'FAIL'} ${what} (${how})${detail ? `: ${detail}` : ''}`
  );
}

const work = mkdtempSync(join(PARENT, 'drawsmith-install-'));
function cleanUp(): void {
  if (!KEEP) rmSync(work, { recursive: true, force: true });
}
const watchdog = setTimeout(() => {
  console.log(`FAIL stopped after ${LIMIT_MS / 60_000} minutes`);
  cleanUp();
  process.exit(1);
}, LIMIT_MS);
process.on('SIGINT', () => {
  cleanUp();
  process.exit(130);
});

// ---------------------------------------------------------------------------
// Pack and read each tarball.

function exportTargets(value: unknown): string[] {
  if (typeof value === 'string') return [value];
  if (value && typeof value === 'object')
    return Object.values(value).flatMap(exportTargets);
  return [];
}

/** Whether a target of the export map names no file of the tarball. */
function targetMissing(files: Set<string>, target: string): boolean {
  const path = target.replace(/^\.\//, '');
  if (!path.includes('*')) return !files.has(path);
  const [before = '', after = ''] = path.split('*');
  return ![...files].some(f => f.startsWith(before) && f.endsWith(after));
}

function filesUnder(dir: string, base = dir): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const path = join(dir, entry.name);
    return entry.isDirectory()
      ? filesUnder(path, base)
      : [relative(base, path).split('\\').join('/')];
  });
}

const BUILTIN = new Set(builtinModules);

/** The package a bare specifier names, or null for a relative path or a
 *  module of the runtime. */
function packageOf(specifier: string): string | null {
  if (/^(\.|\/|node:|bun:|data:|https?:)|[$`{]/.test(specifier)) return null;
  const parts = specifier.split('/');
  const name = specifier.startsWith('@')
    ? parts.slice(0, 2).join('/')
    : (parts[0] ?? '');
  if (BUILTIN.has(name) || BUILTIN.has(specifier)) return null;
  return name;
}

const IMPORT =
  /(?:\bfrom\s*|\bimport\s*\(\s*|\brequire\s*\(\s*|^\s*import\s+|\bimport\s*)['"]([^'"\s]+)['"]/gm;

/** Every package a built file imports, with one file that does. */
function importsOf(dir: string, files: string[]): Map<string, string> {
  const found = new Map<string, string>();
  for (const file of files) {
    if (!/\.(c|m)?js$|\.d\.(c|m)?ts$/.test(file)) continue;
    // A declaration file's comments hold usage examples, not imports. Built
    // code is read whole, since a string there may hold `/*`.
    const raw = readFileSync(join(dir, file), 'utf8');
    const text = /\.d\.(c|m)?ts$/.test(file)
      ? raw.replace(/\/\*[\s\S]*?\*\//g, '')
      : raw;
    for (const match of text.matchAll(IMPORT)) {
      const name = packageOf(match[1] ?? '');
      if (name && !found.has(name)) found.set(name, file);
    }
  }
  return found;
}

/** `@types/x` for `x`, `@types/a__b` for `@a/b`. */
function typesPackage(name: string): string {
  return `@types/${name.replace(/^@/, '').replace('/', '__')}`;
}

/** The relative links of a README, as Markdown links, images and HTML
 *  `href` or `src`, that name no file of the tarball. Code is left out, since
 *  a link written inside it is an example. */
function brokenLinks(text: string, files: Set<string>): string[] {
  const prose = text.replace(/```[\s\S]*?```/g, '').replace(/`[^`\n]*`/g, '');
  const targets = [
    ...prose.matchAll(/\]\(\s*<?([^)\s>]+)>?(?:\s+"[^"]*")?\s*\)/g),
    ...prose.matchAll(/\b(?:href|src)=["']([^"']+)["']/g),
  ].map(match => match[1] ?? '');
  const broken: string[] = [];
  for (const target of targets) {
    if (/^([a-z][a-z0-9+.-]*:|#|\/\/)/i.test(target)) continue;
    const file = posix
      .normalize(target.split(/[?#]/)[0] ?? '')
      .replace(/^\.\/|\/$/g, '');
    if (!file || file === '.' || file.startsWith('..')) {
      broken.push(target);
      continue;
    }
    const folder = `${file}/`;
    if (!files.has(file) && ![...files].some(f => f.startsWith(folder)))
      broken.push(target);
  }
  return [...new Set(broken)];
}

interface Packed {
  name: string;
  tgz: string;
}

const tarballs = join(work, 'tarballs');
mkdirSync(tarballs);
const packed = new Map<string, Packed>();

function pack(): void {
  for (const pkg of listPackages(ROOT)) {
    const name = pkg.manifest.name ?? pkg.path;
    if (!existsSync(join(pkg.dir, 'dist'))) {
      report(name, 'pack', false, 'no dist/: run `bun run build` first');
      continue;
    }
    const before = new Set(readdirSync(tarballs));
    const r = run(
      ['bun', 'pm', 'pack', '--destination', tarballs, '--quiet'],
      pkg.dir
    );
    const file = readdirSync(tarballs).find(f => !before.has(f));
    if (r.code !== 0 || !file) {
      report(name, 'pack', false, tail(r.out, 5));
      continue;
    }
    const tgz = join(tarballs, file);
    packed.set(name, { name, tgz });
    const opened = join(work, 'opened', name);
    mkdirSync(opened, { recursive: true });
    run(['tar', '-xzf', tgz, '-C', opened, '--strip-components=1'], work);
    const list = filesUnder(opened);
    const files = new Set(list);
    const text = readFileSync(join(opened, 'package.json'), 'utf8');
    const shipped = JSON.parse(text) as {
      exports?: unknown;
      bin?: string | Record<string, string>;
      dependencies?: Record<string, string>;
      peerDependencies?: Record<string, string>;
      optionalDependencies?: Record<string, string>;
    };
    const problems: string[] = [];
    if (text.includes('workspace:'))
      problems.push('a workspace: version is left in package.json');
    for (const needed of ['README.md', 'LICENSE'])
      if (!files.has(needed)) problems.push(`no ${needed}`);
    if (files.has('README.md'))
      for (const link of brokenLinks(
        readFileSync(join(opened, 'README.md'), 'utf8'),
        files
      ))
        problems.push(`README.md links ${link}, which is not in the tarball`);
    for (const target of exportTargets(shipped.exports))
      if (targetMissing(files, target)) problems.push(`no file for ${target}`);
    const bins =
      typeof shipped.bin === 'string'
        ? [shipped.bin]
        : Object.values(shipped.bin ?? {});
    for (const bin of bins) {
      const path = bin.replace(/^\.\//, '');
      if (!files.has(path)) problems.push(`no file for bin ${bin}`);
      else if (!readFileSync(join(opened, path), 'utf8').startsWith('#!'))
        problems.push(`bin ${bin} has no #! line`);
    }
    const declared = new Set([
      name,
      ...Object.keys(shipped.dependencies ?? {}),
      ...Object.keys(shipped.peerDependencies ?? {}),
      ...Object.keys(shipped.optionalDependencies ?? {}),
    ]);
    for (const [dep, file] of importsOf(opened, list))
      if (!declared.has(dep) && !declared.has(typesPackage(dep)))
        problems.push(`${file} imports ${dep}, which is not declared`);
    const kb = (Bun.file(tgz).size / 1024).toFixed(0);
    report(
      name,
      'pack',
      problems.length === 0,
      problems.length ? problems.join('; ') : `${kb} kB, ${files.size} files`
    );
  }
}

// ---------------------------------------------------------------------------
// One project per case and manager.

interface Project {
  dir: string;
  manager: Manager;
}

/** Writes a project, installs it, and checks that what it installed is the
 *  tarballs and nothing from the repository. */
function project(
  manager: Manager,
  name: string,
  ours: string[],
  dependencies: Record<string, string | undefined>,
  devDependencies: Record<string, string | undefined> = {},
  extra: Record<string, unknown> = {}
): Project | null {
  const dir = join(work, manager, name);
  mkdirSync(dir, { recursive: true });
  const local = Object.fromEntries(
    [...packed.values()].map(p => [p.name, `file:${p.tgz}`])
  );
  const mine = Object.fromEntries(ours.map(n => [n, local[n]]));
  writeFileSync(
    join(dir, 'package.json'),
    `${JSON.stringify(
      {
        name: `install-test-${name}`,
        private: true,
        version: '0.0.0',
        type: 'module',
        dependencies: { ...mine, ...dependencies },
        devDependencies,
        // Our packages depend on each other by version, which is not on the
        // registry yet: point those at the tarballs too.
        overrides: local,
        ...extra,
      },
      null,
      2
    )}\n`
  );
  const install =
    manager === 'npm'
      ? run(
          ['npm', 'install', '--no-audit', '--no-fund', '--loglevel=error'],
          dir
        )
      : run(['bun', 'install', '--no-progress'], dir);
  if (install.code !== 0) {
    report(name, `${manager} install`, false, tail(install.out));
    return null;
  }
  // Nothing installed may lead back into the repository.
  const scope = join(dir, 'node_modules/@drawsmith');
  const leaks: string[] = [];
  for (const entry of existsSync(scope) ? readdirSync(scope) : []) {
    const path = join(scope, entry);
    const real = realpathSync(path);
    if (real.startsWith(ROOT) || lstatSync(path).isSymbolicLink())
      leaks.push(`@drawsmith/${entry} -> ${real}`);
  }
  if (leaks.length) {
    report(name, `${manager} install`, false, leaks.join('; '));
    return null;
  }
  return { dir, manager };
}

function write(dir: string, files: Record<string, string>): void {
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, path)), { recursive: true });
    writeFileSync(join(dir, path), text);
  }
}

/** (a) A Node script, ESM and CommonJS, that writes an SVG. */
function nodeCase(manager: Manager): void {
  const p = project(manager, 'node', ['@drawsmith/core'], {});
  if (!p) return;
  const draw = (load: string) => `${load}
const { writeFileSync } = FS;
const result = await renderDiagram(${JSON.stringify(MERMAID)});
if (result.status !== 'ok') throw new Error(result.status + ': ' + (result.message ?? ''));
writeFileSync(OUT, result.svg);
`;
  write(p.dir, {
    'esm.mjs': draw(
      `import * as FS from 'node:fs';\nimport { renderDiagram } from '@drawsmith/core/render';\nconst OUT = 'esm.svg';`
    ),
    'cjs.cjs': `const FS = require('node:fs');
const { renderDiagram } = require('@drawsmith/core/render');
const OUT = 'cjs.svg';
(async () => {${draw('')}})().catch(error => { console.error(error); process.exit(1); });
`,
  });
  for (const [how, file, out] of [
    ['esm', 'esm.mjs', 'esm.svg'],
    ['cjs', 'cjs.cjs', 'cjs.svg'],
  ] as const) {
    const r = run(['node', file], p.dir, 120_000);
    const svg = existsSync(join(p.dir, out))
      ? readFileSync(join(p.dir, out), 'utf8')
      : '';
    const ok = r.code === 0 && svg.startsWith('<svg') && svg.includes('Start');
    report(
      `node ${how}`,
      manager,
      ok,
      ok ? `${(svg.length / 1024).toFixed(0)} kB SVG` : tail(r.out)
    );
  }
}

/** (b) A Vite and React app with a Diagram and an editor. */
function viteCase(manager: Manager): void {
  const p = project(
    manager,
    'vite',
    ['@drawsmith/core', '@drawsmith/dom', '@drawsmith/react'],
    { react: VITE_APP?.react, 'react-dom': VITE_APP?.['react-dom'] },
    { vite: VITE?.vite, '@vitejs/plugin-react': VITE?.['@vitejs/plugin-react'] }
  );
  if (!p) return;
  write(p.dir, {
    'vite.config.js': `import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
export default defineConfig({ plugins: [react()] });
`,
    'index.html': `<!doctype html>
<html lang="en">
  <head><meta charset="utf-8" /><title>Install test</title></head>
  <body><div id="root"></div><script type="module" src="/src/main.jsx"></script></body>
</html>
`,
    'src/main.jsx': `import '@drawsmith/core/theme.css';
import '@drawsmith/core/fonts.css';
import { fromMermaid } from '@drawsmith/core/mermaid';
import { Diagram } from '@drawsmith/react';
import { Canvas, EditorRoot } from '@drawsmith/react/edit';
import { createRoot } from 'react-dom/client';

const text = ${JSON.stringify(MERMAID)};
const read = fromMermaid(text);

function App() {
  return (
    <main>
      <Diagram source={text} style={{ height: 320 }} />
      <EditorRoot defaultDoc={read.status === 'ok' ? read.doc : undefined}>
        <Canvas style={{ height: 480 }} />
      </EditorRoot>
    </main>
  );
}

createRoot(document.getElementById('root')).render(<App />);
`,
  });
  const r = run(['node', 'node_modules/vite/bin/vite.js', 'build'], p.dir);
  const assets = existsSync(join(p.dir, 'dist/assets'))
    ? readdirSync(join(p.dir, 'dist/assets'))
    : [];
  const problems: string[] = [];
  if (r.code !== 0) problems.push(tail(r.out));
  else {
    if (!assets.some(f => f.endsWith('.css'))) problems.push('no stylesheet');
    if (!assets.some(f => /\.woff2?$/.test(f)))
      problems.push('no font file emitted');
    if (!assets.some(f => /elk-worker.*\.js$/.test(f)))
      problems.push('no layout worker emitted');
    const warned = r.out
      .split('\n')
      .filter(l => /could not be resolved|didn't resolve|not found/i.test(l));
    if (warned.length) problems.push(warned.slice(0, 5).join('; '));
  }
  report(
    'vite build',
    manager,
    problems.length === 0,
    problems.length ? problems.join('; ') : `${assets.length} assets`
  );
}

/** (c) A Next.js App Router app: on the server and in a client component. */
function nextCase(manager: Manager): void {
  const p = project(
    manager,
    'next',
    ['@drawsmith/core', '@drawsmith/dom', '@drawsmith/react'],
    {
      next: NEXT?.next,
      react: NEXT?.react,
      'react-dom': NEXT?.['react-dom'],
    },
    {
      typescript: TOOLS?.typescript,
      '@types/node': NEXT_DEV?.['@types/node'],
      '@types/react': NEXT_DEV?.['@types/react'],
      '@types/react-dom': NEXT_DEV?.['@types/react-dom'],
    }
  );
  if (!p) return;
  write(p.dir, {
    'next.config.mjs': `export default { turbopack: { root: import.meta.dirname } };\n`,
    'tsconfig.json': `${JSON.stringify(
      {
        compilerOptions: {
          target: 'ES2022',
          lib: ['dom', 'dom.iterable', 'esnext'],
          strict: true,
          noEmit: true,
          module: 'esnext',
          moduleResolution: 'bundler',
          jsx: 'react-jsx',
          isolatedModules: true,
          esModuleInterop: true,
          skipLibCheck: true,
          plugins: [{ name: 'next' }],
        },
        include: ['next-env.d.ts', '**/*.ts', '**/*.tsx'],
        exclude: ['node_modules'],
      },
      null,
      2
    )}\n`,
    'app/layout.tsx': `import '@drawsmith/core/theme.css';
import '@drawsmith/core/fonts.css';
import type { ReactNode } from 'react';

export default function Layout({ children }: { children: ReactNode }) {
  return (
    <html lang='en'>
      <body>{children}</body>
    </html>
  );
}
`,
    'app/page.tsx': `import { ServerDiagram } from '@drawsmith/react/server';
import { InBrowser } from './in-browser';

const text = ${JSON.stringify(MERMAID)};

export default function Page() {
  return (
    <main>
      <ServerDiagram source={text} className='on-server' />
      <InBrowser text={text} />
    </main>
  );
}
`,
    'app/in-browser.tsx': `'use client';

import { Diagram } from '@drawsmith/react';

export function InBrowser({ text }: { text: string }) {
  return <Diagram source={text} style={{ height: 320 }} />;
}
`,
  });
  const r = run(
    ['node', 'node_modules/next/dist/bin/next', 'build'],
    p.dir,
    600_000
  );
  const problems: string[] = [];
  if (r.code !== 0) problems.push(tail(r.out, 20));
  else {
    const html = join(p.dir, '.next/server/app/index.html');
    const page = existsSync(html) ? readFileSync(html, 'utf8') : '';
    if (!page) problems.push('no prerendered page');
    else if (!/<svg[^>]*drawsmith-diagram/.test(page))
      problems.push('the prerendered page holds no drawn diagram');
  }
  report(
    'next build',
    manager,
    problems.length === 0,
    problems.join('; ') || 'server drawing in the HTML'
  );
}

/** (d) The command line, through npx, to SVG and PNG. */
function cliCase(manager: Manager): void {
  const p = project(
    manager,
    'cli',
    [
      '@drawsmith/cli',
      '@drawsmith/core',
      '@drawsmith/icons',
      '@drawsmith/export',
    ],
    {}
  );
  if (!p) return;
  write(p.dir, { 'flow.mmd': MERMAID });
  for (const to of ['svg', 'png'] as const) {
    const r = run(
      [
        'npx',
        '--no',
        'drawsmith',
        'render',
        'flow.mmd',
        '--out',
        'out',
        '--to',
        to,
      ],
      p.dir,
      120_000
    );
    const file = join(p.dir, `out/flow.${to}`);
    const bytes = existsSync(file) ? readFileSync(file) : Buffer.alloc(0);
    const ok =
      r.code === 0 &&
      (to === 'svg'
        ? bytes.toString('utf8').startsWith('<svg')
        : bytes[0] === 0x89 && bytes[1] === 0x50);
    report(
      `npx drawsmith render --to ${to}`,
      manager,
      ok,
      ok ? `${(bytes.length / 1024).toFixed(0)} kB` : tail(r.out)
    );
  }
}

/** Every public entry of an installed package, wildcards expanded from the
 *  files that match them. Stylesheets, JSON and fonts are left out. */
function entriesOf(dir: string, name: string): string[] {
  const manifest = readManifest(dir);
  const out: string[] = [];
  for (const [key, value] of Object.entries(
    (manifest.exports ?? {}) as Record<string, unknown>
  )) {
    if (typeof value === 'string') continue;
    const sub = key === '.' ? '' : key.slice(1);
    if (!key.includes('*')) {
      out.push(`${name}${sub}`);
      continue;
    }
    const target = exportTargets(value).find(t => t.endsWith('.js')) ?? '';
    const folder = target.slice(2, target.lastIndexOf('/'));
    const suffix = target.slice(target.lastIndexOf('*') + 1);
    for (const file of readdirSync(join(dir, folder)).sort())
      if (file.endsWith(suffix) && !file.endsWith(`.d${suffix}`))
        out.push(`${name}${sub.replace('*', file.slice(0, -suffix.length))}`);
  }
  return out;
}

/** (e) Every entry type-checked under bundler and node16. */
function typesCase(manager: Manager): void {
  const p = project(
    manager,
    'types',
    [...packed.keys()],
    { react: VITE_APP?.react, 'react-dom': VITE_APP?.['react-dom'] },
    {
      typescript: TOOLS?.typescript,
      '@types/react': TOOLS?.['@types/react'],
      '@types/react-dom': TOOLS?.['@types/react-dom'],
      '@types/node': NEXT_DEV?.['@types/node'],
    }
  );
  if (!p) return;
  const entries = [...packed.keys()].flatMap(name =>
    entriesOf(join(p.dir, 'node_modules', name), name)
  );
  for (const entry of entries) {
    const file = entry.replace(/[@/]/g, '_');
    write(p.dir, {
      [`src/${file}.mts`]: `import * as m from '${entry}';\nexport const x: unknown = m;\n`,
      [`src/${file}.cts`]: `import m = require('${entry}');\nexport const x: unknown = m;\n`,
    });
  }
  const modes = [
    ['bundler', 'preserve', 'bundler', 'mts'],
    ['node16 esm', 'node16', 'node16', 'mts'],
    ['node16 cjs', 'node16', 'node16', 'cts'],
  ] as const;
  for (const [label, module, resolution, ext] of modes) {
    const config = `tsconfig.${label.replace(' ', '-')}.json`;
    write(p.dir, {
      [config]: JSON.stringify({
        compilerOptions: {
          strict: true,
          skipLibCheck: false,
          noEmit: true,
          target: 'es2022',
          lib: ['es2022', 'dom', 'dom.iterable'],
          types: ['node'],
          module,
          moduleResolution: resolution,
        },
        include: [`src/*.${ext}`],
      }),
    });
    const r = run(
      [
        'node',
        'node_modules/typescript/bin/tsc',
        '-p',
        config,
        '--pretty',
        'false',
      ],
      p.dir
    );
    report(
      `tsc ${label}`,
      manager,
      r.code === 0,
      r.code === 0 ? `${entries.length} entries` : tail(r.out, 15)
    );
  }
}

// ---------------------------------------------------------------------------

const CASE_RUNNERS: Record<string, (manager: Manager) => void> = {
  node: nodeCase,
  vite: viteCase,
  next: nextCase,
  cli: cliCase,
  types: typesCase,
};

const started = performance.now();
try {
  pack();
  for (const manager of MANAGERS)
    for (const name of CASES) {
      const runner = CASE_RUNNERS[name];
      if (!runner) throw new Error(`unknown case ${name}`);
      runner(manager);
    }
} catch (error) {
  report('install test', 'run', false, String(error));
} finally {
  clearTimeout(watchdog);
}

const failed = rows.filter(r => !r.ok);
console.log(
  `\n${rows.length - failed.length} passed, ${failed.length} failed, ${(
    (performance.now() - started) / 1000
  ).toFixed(0)} s`
);
if (KEEP) console.log(`kept ${work}`);
cleanUp();
process.exit(failed.length ? 1 : 0);
