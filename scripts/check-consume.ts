/* Consumer check. Packs every package as it would be published, installs
   the tarballs into a fresh project in a temporary folder outside the
   repository, and uses them there the way a stranger would. Inside the
   repository everything resolves through workspace links and TypeScript
   paths, which hides a wrong export map, a file left out of a tarball,
   declarations that do not resolve or a dependency that is only there by
   accident; this finds them.

   It checks, one line each: every tarball (no workspace versions, the
   README and licence, a file behind every export and bin), every entry
   imported under Node as an ES module and as CommonJS and under Bun, one
   SVG from @drawsmith/core/render, one PNG from @drawsmith/export/node, the
   installed `drawsmith --help`, and every entry type-checked with `strict`
   and without `skipLibCheck` under moduleResolution bundler, node16 and
   nodenext, as ES module and as CommonJS.

   It needs the network: npm installs React, TypeScript, the type packages
   and the packages' own third-party dependencies from the public registry.
   Nothing is published. It is not part of `bun run test`. Build first
   (`bun run build`). It stops itself after ten minutes and removes its
   folder unless given --keep.

   Usage: bun scripts/check-consume.ts [--keep] [--dir <parent folder>] */
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { argument, listPackages, readManifest } from './lib/workspace';

const ROOT = join(import.meta.dir, '..');
const LIMIT_MS = 10 * 60_000;
const KEEP = process.argv.includes('--keep');
const PARENT = resolve(argument('dir') ?? tmpdir());

/* The third-party packages a stranger installs beside ours, at the versions
   the repository builds and tests with. */
const REACT = readManifest(join(ROOT, 'packages/react')).devDependencies;
const EXPORT = readManifest(join(ROOT, 'packages/export')).devDependencies;
const TOOLS = readManifest(ROOT).devDependencies;

/* The type-check matrix: each resolution mode, as ES module (.mts) and as
   CommonJS (.cts). `bundler` takes `module: preserve`, under which a .cts
   file's `import = require` resolves through the `require` condition. */
const MODES = [
  { name: 'bundler', module: 'preserve', resolution: 'bundler' },
  { name: 'node16', module: 'node16', resolution: 'node16' },
  { name: 'nodenext', module: 'nodenext', resolution: 'nodenext' },
] as const;

const DIAGRAM =
  'flowchart LR\\n  a[Start] --> b{Choose}\\n  b -- yes --> c[Done]';

let failures = 0;

function report(ok: boolean, what: string, detail = ''): void {
  if (!ok) failures++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}${detail ? `: ${detail}` : ''}`);
}

interface Ran {
  code: number;
  out: string;
}

/** Runs a command to its end, or until `ms` has passed. */
function run(cmd: string[], cwd: string, ms = 120_000): Ran {
  const proc = Bun.spawnSync(cmd, {
    cwd,
    stdout: 'pipe',
    stderr: 'pipe',
    timeout: ms,
    env: { ...process.env, npm_config_update_notifier: 'false' },
  });
  return {
    code: proc.exitCode ?? 1,
    out: proc.stdout.toString() + proc.stderr.toString(),
  };
}

function firstLines(text: string, n: number): string {
  return text
    .split('\n')
    .filter(line => line.trim())
    .slice(0, n)
    .join('\n      ');
}

const work = mkdtempSync(join(PARENT, 'drawsmith-consume-'));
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

/** The files an export map's target names inside a tarball, `*` matched
 *  against the listing. */
function targetsMissing(files: Set<string>, target: string): boolean {
  const path = `package/${target.replace(/^\.\//, '')}`;
  if (!path.includes('*')) return !files.has(path);
  const [before = '', after = ''] = path.split('*');
  return ![...files].some(f => f.startsWith(before) && f.endsWith(after));
}

function exportTargets(value: unknown): string[] {
  if (typeof value === 'string') return [value];
  if (value && typeof value === 'object')
    return Object.values(value).flatMap(exportTargets);
  return [];
}

/** Every public entry of an installed package, wildcards expanded from the
 *  files that match them. */
function entriesOf(dir: string, name: string): string[] {
  const manifest = readManifest(dir);
  const out: string[] = [];
  for (const [key, value] of Object.entries(
    (manifest.exports ?? {}) as Record<string, unknown>
  )) {
    if (typeof value === 'string') continue; // stylesheets, JSON, fonts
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

try {
  const started = performance.now();
  const packages = listPackages(ROOT);

  // Pack.
  const tarballs = join(work, 'tarballs');
  mkdirSync(tarballs);
  const packed = new Map<string, string>();
  for (const pkg of packages) {
    const name = pkg.manifest.name ?? pkg.path;
    if (!existsSync(join(pkg.dir, 'dist'))) {
      report(false, `pack ${name}`, 'no dist/; run `bun run build` first');
      continue;
    }
    const before = new Set(readdirSync(tarballs));
    const r = run(['bun', 'pm', 'pack', '--destination', tarballs], pkg.dir);
    const file = readdirSync(tarballs).find(f => !before.has(f));
    if (r.code !== 0 || !file) {
      report(false, `pack ${name}`, firstLines(r.out, 5));
      continue;
    }
    const tgz = join(tarballs, file);
    packed.set(name, tgz);
    const files = new Set(
      run(['tar', '-tzf', tgz], work).out.split('\n').filter(Boolean)
    );
    const manifest = run(['tar', '-xzOf', tgz, 'package/package.json'], work);
    const problems: string[] = [];
    if (manifest.out.includes('workspace:'))
      problems.push('a workspace: version is left in package.json');
    for (const needed of ['README.md', 'LICENSE'])
      if (!files.has(`package/${needed}`)) problems.push(`no ${needed}`);
    const shipped = JSON.parse(manifest.out) as {
      exports?: unknown;
      bin?: string | Record<string, string>;
    };
    for (const target of exportTargets(shipped.exports))
      if (targetsMissing(files, target)) problems.push(`no file for ${target}`);
    const bins =
      typeof shipped.bin === 'string'
        ? [shipped.bin]
        : Object.values(shipped.bin ?? {});
    for (const bin of bins) {
      const path = `package/${bin.replace(/^\.\//, '')}`;
      if (!files.has(path)) problems.push(`no file for bin ${bin}`);
      else if (!run(['tar', '-xzOf', tgz, path], work).out.startsWith('#!'))
        problems.push(`bin ${bin} has no #! line`);
    }
    const kb = (Bun.file(tgz).size / 1024).toFixed(0);
    report(
      problems.length === 0,
      `pack ${name}`,
      problems.length ? problems.join('; ') : `${kb} kB, ${files.size} files`
    );
  }

  // Install into a project that knows nothing of the repository. Overrides
  // point the packages' dependencies on each other at the tarballs too.
  const app = join(work, 'app');
  mkdirSync(app);
  const local = Object.fromEntries(
    [...packed].map(([name, tgz]) => [name, `file:${tgz}`])
  );
  writeFileSync(
    join(app, 'package.json'),
    `${JSON.stringify(
      {
        name: 'drawsmith-consumer',
        private: true,
        type: 'module',
        dependencies: {
          ...local,
          react: REACT?.react,
          'react-dom': REACT?.['react-dom'],
        },
        devDependencies: {
          typescript: TOOLS?.typescript,
          '@types/react': REACT?.['@types/react'],
          '@types/react-dom': REACT?.['@types/react-dom'],
          '@types/node': EXPORT?.['@types/node'],
        },
        overrides: local,
      },
      null,
      2
    )}\n`
  );
  const install = run(
    ['npm', 'install', '--no-audit', '--no-fund', '--loglevel=error'],
    app,
    300_000
  );
  report(
    install.code === 0,
    'npm install from the tarballs',
    install.code === 0 ? '' : firstLines(install.out, 8)
  );
  if (install.code !== 0) throw new Error('install failed');

  const entries = [...packed.keys()].flatMap(name =>
    entriesOf(join(app, 'node_modules', name), name)
  );

  // Every entry, imported and required, in Node and in Bun.
  writeFileSync(
    join(app, 'imports.mjs'),
    `import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const out = {};
for (const entry of ${JSON.stringify(entries)}) {
  const result = {};
  for (const [how, load] of [['esm', e => import(e)], ['cjs', e => require(e)]]) {
    try {
      const m = await load(entry);
      result[how] = Object.keys(m).filter(k => k !== 'default' && k !== '__esModule').length ? 'ok' : 'empty';
    } catch (error) {
      result[how] = String(error).split('\\n')[0];
    }
  }
  out[entry] = result;
}
console.log(JSON.stringify(out));
process.exit(0);
`
  );
  const loaded: Record<string, Record<string, Record<string, string>>> = {};
  for (const runtime of ['node', 'bun']) {
    const r = run([runtime, 'imports.mjs'], app);
    try {
      loaded[runtime] = JSON.parse(r.out.trim().split('\n').at(-1) ?? '');
    } catch {
      report(false, `import under ${runtime}`, firstLines(r.out, 5));
    }
  }
  for (const entry of entries) {
    const results = [
      ['node esm', loaded.node?.[entry]?.esm],
      ['node cjs', loaded.node?.[entry]?.cjs],
      ['bun esm', loaded.bun?.[entry]?.esm],
      ['bun cjs', loaded.bun?.[entry]?.cjs],
    ];
    const bad = results.filter(
      ([, result]) => result !== 'ok' && result !== 'empty'
    );
    const empty = results.every(([, result]) => result === 'empty');
    report(
      bad.length === 0,
      `import ${entry}`,
      bad.length
        ? bad
            .map(([how, result]) => `${how}: ${result ?? 'not run'}`)
            .join('; ')
        : empty
          ? 'exports nothing yet'
          : ''
    );
  }

  // One SVG and one PNG.
  writeFileSync(
    join(app, 'draw.mjs'),
    `import { renderDiagram } from '@drawsmith/core/render';
import { renderDiagramPng } from '@drawsmith/export/node';
const svg = await renderDiagram('${DIAGRAM}', { colors: 'light' });
const png = await renderDiagramPng('${DIAGRAM}', { scale: 2 });
console.log(JSON.stringify({
  svg: svg.status === 'ok' && svg.svg.startsWith('<svg') ? 'ok' : svg.status + ' ' + (svg.message ?? ''),
  png: png.status === 'ok' && png.png[0] === 0x89 && png.png[1] === 0x50 ? 'ok ' + png.width + 'x' + png.height : png.status + ' ' + (png.message ?? ''),
}));
`
  );
  const drawn = run(['node', 'draw.mjs'], app);
  let drawing: { svg?: string; png?: string } = {};
  try {
    drawing = JSON.parse(drawn.out.trim().split('\n').at(-1) ?? '');
  } catch {
    drawing = { svg: firstLines(drawn.out, 3), png: firstLines(drawn.out, 3) };
  }
  report(
    drawing.svg === 'ok',
    'SVG from @drawsmith/core/render',
    drawing.svg === 'ok' ? '' : drawing.svg
  );
  report(
    drawing.png?.startsWith('ok') ?? false,
    'PNG from @drawsmith/export/node',
    drawing.png?.replace(/^ok /, '')
  );

  // The command line, through the bin npm linked.
  const help = run([join(app, 'node_modules/.bin/drawsmith'), '--help'], app);
  report(
    help.code === 0 && help.out.includes('Usage:'),
    'drawsmith --help',
    help.code === 0 ? '' : firstLines(help.out, 3)
  );

  // Every entry type-checked, strict, with library checks on.
  const src = join(app, 'types');
  mkdirSync(src);
  for (const entry of entries) {
    const file = entry.replace(/[@/]/g, '_');
    writeFileSync(
      join(src, `${file}.mts`),
      `import * as m from '${entry}';\nexport const x: unknown = m;\n`
    );
    writeFileSync(
      join(src, `${file}.cts`),
      `import m = require('${entry}');\nexport const x: unknown = m;\n`
    );
  }
  const tsc = join(app, 'node_modules/.bin/tsc');
  for (const mode of MODES) {
    for (const [format, ext] of [
      ['esm', 'mts'],
      ['cjs', 'cts'],
    ] as const) {
      const config = join(app, `tsconfig.${mode.name}.${format}.json`);
      writeFileSync(
        config,
        JSON.stringify({
          compilerOptions: {
            strict: true,
            skipLibCheck: false,
            noEmit: true,
            target: 'es2022',
            lib: ['es2022', 'dom', 'dom.iterable'],
            types: ['node'],
            module: mode.module,
            moduleResolution: mode.resolution,
          },
          include: [`types/*.${ext}`],
        })
      );
      const r = run([tsc, '-p', config, '--pretty', 'false'], app, 300_000);
      report(
        r.code === 0,
        `types ${mode.name} ${format}`,
        r.code === 0 ? `${entries.length} entries` : firstLines(r.out, 10)
      );
    }
  }
  console.log(`${((performance.now() - started) / 1000).toFixed(0)} s`);
} catch (error) {
  if (!(error instanceof Error && error.message === 'install failed'))
    report(false, 'check', String(error));
} finally {
  clearTimeout(watchdog);
  if (KEEP) console.log(`kept ${work}`);
  cleanUp();
}
process.exit(failures ? 1 : 0);
