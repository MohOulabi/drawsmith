/* The built command run as a real subprocess, under Node and under Bun,
   over files in a temporary folder and over the repository's corpus. These
   need `bun run build` first, and Bun on the PATH. */

import { spawn, spawnSync } from 'node:child_process';
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { availableParallelism, tmpdir } from 'node:os';
import { join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { renderDiagram } from '@drawsmith/core/render';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const PACKAGE = fileURLToPath(new URL('..', import.meta.url));
const BIN = join(PACKAGE, 'dist', 'bin.js');
const REPO = resolve(PACKAGE, '../..');
const CORPUS = join(REPO, 'corpus');
const RUNTIMES = ['node', 'bun'] as const;
type Runtime = (typeof RUNTIMES)[number];

interface Ran {
  code: number | null;
  stdout: string;
  stderr: string;
}

/** The environment of every run, without GITHUB_ACTIONS unless asked, so
 *  the output is the same on a laptop and in CI. */
function env(extra: Record<string, string> = {}): NodeJS.ProcessEnv {
  const out: NodeJS.ProcessEnv = { ...process.env, ...extra };
  if (!('GITHUB_ACTIONS' in extra)) delete out.GITHUB_ACTIONS;
  return out;
}

function drawsmith(
  runtime: Runtime,
  args: string[],
  options: { cwd: string; input?: string; env?: Record<string, string> }
): Ran {
  const ran = spawnSync(runtime, [BIN, ...args], {
    cwd: options.cwd,
    input: options.input ?? '',
    env: env(options.env),
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  });
  if (ran.error) throw ran.error;
  return { code: ran.status, stdout: ran.stdout, stderr: ran.stderr };
}

/** How long one run of the command may take before it counts as hung:
 *  far beyond a draw of one small diagram on a busy machine. */
const RUN_LIMIT_MS = 30_000;

/** `drawsmith` without waiting: the run as a promise, so several runs go
 *  side by side. A run still going after `RUN_LIMIT_MS` is killed and
 *  fails, naming its arguments, so a hang is reported as one. */
function drawsmithLater(
  runtime: Runtime,
  args: string[],
  options: { cwd: string }
): Promise<Ran> {
  return new Promise((done, fail) => {
    const child = spawn(runtime, [BIN, ...args], {
      cwd: options.cwd,
      env: env(),
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    child.stdout.setEncoding('utf8').on('data', (t: string) => {
      stdout += t;
    });
    child.stderr.setEncoding('utf8').on('data', (t: string) => {
      stderr += t;
    });
    const timer = setTimeout(() => {
      child.kill('SIGKILL');
      fail(
        new Error(`${runtime} ${args.join(' ')} hung for ${RUN_LIMIT_MS} ms`)
      );
    }, RUN_LIMIT_MS);
    child.on('error', error => {
      clearTimeout(timer);
      fail(error);
    });
    child.on('close', code => {
      clearTimeout(timer);
      done({ code, stdout, stderr });
    });
  });
}

/** `jobs` run at most `width` at a time, their results in order. */
async function inTurn<T>(
  jobs: readonly (() => Promise<T>)[],
  width: number
): Promise<T[]> {
  const out: T[] = new Array(jobs.length);
  let next = 0;
  const lane = async (): Promise<void> => {
    while (next < jobs.length) {
      const i = next++;
      out[i] = await (jobs[i] as () => Promise<T>)();
    }
  };
  await Promise.all(Array.from({ length: Math.min(width, jobs.length) }, lane));
  return out;
}

/** Every file under a folder, relative with forward slashes, mapped to its
 *  bytes as base64 so two trees compare with one toEqual. */
function tree(dir: string): Record<string, string> {
  const out: Record<string, string> = {};
  const walk = (at: string): void => {
    for (const name of readdirSync(at).sort()) {
      const path = join(at, name);
      if (statSync(path).isDirectory()) walk(path);
      else
        out[relative(dir, path).split(sep).join('/')] =
          readFileSync(path).toString('base64');
    }
  };
  if (existsSync(dir)) walk(dir);
  return out;
}

interface Report {
  exitCode: number;
  files: {
    file: string;
    status: string;
    outputs: string[];
    problems: {
      severity: string;
      code: string;
      path?: string;
      line?: number;
      id?: string;
    }[];
  }[];
}

let work: string;

beforeAll(() => {
  if (!existsSync(BIN))
    throw new Error(
      'The command is not built: run `bun run build` before these tests.'
    );
  work = mkdtempSync(join(tmpdir(), 'drawsmith-cli-'));
});
afterAll(() => rmSync(work, { recursive: true, force: true }));

function folder(name: string): string {
  const dir = join(work, name);
  mkdirSync(dir, { recursive: true });
  return dir;
}

describe('render over the corpus', () => {
  // Draws the corpus four times, in two runtimes.
  it('draws every supported file the same, twice, in Node and in Bun', {
    timeout: 120_000,
  }, async () => {
    const runs: Record<string, Record<string, string>> = {};
    const reports: Record<string, Report> = {};
    for (const runtime of RUNTIMES)
      for (const round of [1, 2]) {
        const out = folder(`corpus-${runtime}-${round}`);
        const ran = drawsmith(
          runtime,
          [
            'render',
            'mermaid/**/*.mmd',
            'json/**/*.json',
            '--out',
            out,
            '--colors',
            'light,dark',
            '--json',
          ],
          { cwd: CORPUS }
        );
        const report = JSON.parse(ran.stdout) as Report;
        expect(ran.stderr, runtime).toBe('');
        runs[`${runtime}-${round}`] = tree(out);
        reports[`${runtime}-${round}`] = report;
      }

    const report = reports['node-1'] as Report;
    expect(report.files.length).toBeGreaterThan(70);
    expect(report.files.map(f => f.file)).toEqual(
      [...report.files.map(f => f.file)].sort()
    );
    // Every file renderDiagram draws gives an SVG per colour mode; a Mermaid
    // type that is recognised but not read is skipped, and the rest failed
    // for the reason renderDiagram gives.
    for (const f of report.files) {
      const text = readFileSync(join(CORPUS, f.file), 'utf8');
      const direct = await renderDiagram(text);
      if (direct.status === 'ok') {
        expect(f.status, f.file).toBe('ok');
        expect(f.outputs, f.file).toHaveLength(2);
      } else if (direct.status === 'unsupported') {
        expect(f.status, f.file).toBe('skipped');
      } else {
        expect(f.status, f.file).toBe('failed');
        expect(direct.status, f.file).toBe('empty');
      }
    }
    expect(report.exitCode).toBe(
      report.files.some(f => f.status === 'failed') ? 1 : 0
    );

    const first = runs['node-1'] as Record<string, string>;
    expect(Object.keys(first).length).toBe(
      report.files.filter(f => f.status === 'ok').length * 2
    );
    for (const [name, bytes] of Object.entries(first))
      expect(Buffer.from(bytes, 'base64').toString('utf8'), name).toMatch(
        /^<svg [\s\S]*<\/svg>$/
      );
    expect(runs['node-2']).toEqual(first);
    expect(runs['bun-1']).toEqual(first);
    expect(runs['bun-2']).toEqual(first);
    // The reports agree too, apart from where they wrote.
    const strip = (r: Report): unknown =>
      r.files.map(f => ({ ...f, outputs: f.outputs.length }));
    expect(strip(reports['bun-1'] as Report)).toEqual(strip(report));
  });
});

describe('check', () => {
  it('passes the corpus documents', () => {
    for (const runtime of RUNTIMES) {
      const ran = drawsmith(runtime, ['check', 'json/**/*.json', '-q'], {
        cwd: CORPUS,
      });
      expect(ran.stderr).toBe('');
      expect(ran.code).toBe(0);
    }
  });

  it('fails an invalid document with its path, place and exit code 1, the same in both runtimes', () => {
    const dir = folder('check');
    writeFileSync(
      join(dir, 'bad.drawsmith.json'),
      '{\n  "version": 1,\n  "nodes": [\n    { "id": "a", "shape": "blob" },\n    { "id": "b" }\n  ],\n  "edges": [{ "id": "e", "from": "a", "to": "zz" }]\n}\n'
    );
    const expected =
      'bad.drawsmith.json:4:18: error: nodes[0].shape: Expected a built-in shape or custom:<name>. [invalid-shape]\n' +
      'bad.drawsmith.json:7:39: error: edges[0].to: No element has id "zz". [unknown-reference]\n';
    for (const runtime of RUNTIMES) {
      const ran = drawsmith(runtime, ['check', 'bad.drawsmith.json'], {
        cwd: dir,
      });
      expect(ran.code, runtime).toBe(1);
      expect(ran.stderr, runtime).toBe(expected);
      expect(ran.stdout, runtime).toBe('check: 1 file, 0 valid, 1 failed.\n');
    }
  });

  it('adds GitHub annotations when GITHUB_ACTIONS is set', () => {
    const dir = folder('check');
    const ran = drawsmith('node', ['check', 'bad.drawsmith.json', '-q'], {
      cwd: dir,
      env: { GITHUB_ACTIONS: 'true' },
    });
    expect(ran.code).toBe(1);
    expect(ran.stdout).toBe(
      '::error file=bad.drawsmith.json,line=4,col=18,title=drawsmith invalid-shape::nodes[0].shape: Expected a built-in shape or custom:<name>.\n' +
        '::error file=bad.drawsmith.json,line=7,col=39,title=drawsmith unknown-reference::edges[0].to: No element has id "zz".\n'
    );
    const without = drawsmith('node', ['check', 'bad.drawsmith.json', '-q'], {
      cwd: dir,
    });
    expect(without.stdout).toBe('');
  });
});

describe('render to PNG and PDF', () => {
  it('prints what the writer said: a font it cannot read and characters no font has', {
    timeout: 120_000,
  }, () => {
    const dir = folder('render-warnings');
    writeFileSync(join(dir, 'cjk.mmd'), 'flowchart LR\n  a[漢字] --> b[ok]\n');
    // A TrueType tag with nothing after it: past the command's own check,
    // unreadable to the renderer.
    writeFileSync(join(dir, 'broken.ttf'), new Uint8Array([0, 1, 0, 0, 7, 7]));
    for (const runtime of RUNTIMES) {
      for (const to of ['png', 'pdf']) {
        const ran = drawsmith(runtime, ['render', 'cjk.mmd', '--to', to], {
          cwd: dir,
        });
        expect(ran.code, `${runtime} ${to}`).toBe(0);
        expect(ran.stderr, `${runtime} ${to}`).toMatch(
          /^cjk\.mmd: warning: No font given has .*漢.* \[glyph-missing\]\n$/
        );
        const json = JSON.parse(
          drawsmith(runtime, ['render', 'cjk.mmd', '--to', to, '--json'], {
            cwd: dir,
          }).stdout
        ) as Report;
        expect(
          json.files[0]?.problems.map(p => [p.severity, p.code]),
          `${runtime} ${to}`
        ).toEqual([['warning', 'glyph-missing']]);
      }
      const font = drawsmith(
        runtime,
        ['render', 'cjk.mmd', '--to', 'png', '--fallback-font', 'broken.ttf'],
        { cwd: dir }
      );
      expect(font.code, runtime).toBe(0);
      expect(font.stderr, runtime).toMatch(
        /: warning: .* \[font-unreadable\]\n/
      );
    }
    // Two colour modes draw the same characters: the warning is said once.
    const twice = drawsmith(
      'node',
      ['render', 'cjk.mmd', '--to', 'png', '--colors', 'light,dark', '--json'],
      { cwd: dir }
    );
    expect((JSON.parse(twice.stdout) as Report).files[0]?.problems.length).toBe(
      1
    );
    const annotated = drawsmith(
      'node',
      ['render', 'cjk.mmd', '--to', 'png', '-q'],
      { cwd: dir, env: { GITHUB_ACTIONS: 'true' } }
    );
    expect(annotated.stdout).toMatch(
      /^::warning file=cjk\.mmd,title=drawsmith glyph-missing::No font given has /
    );
  });
});

describe('globs', () => {
  it('finds nested files with ** when the pattern is quoted', () => {
    const dir = folder('glob');
    for (const path of ['a.mmd', 'x/b.mmd', 'x/y/z/c.mmd', 'x/y/skip.txt']) {
      mkdirSync(join(dir, path, '..'), { recursive: true });
      writeFileSync(join(dir, path), 'flowchart LR\n  a --> b\n');
    }
    for (const runtime of RUNTIMES) {
      const ran = drawsmith(runtime, ['check', '**/*.mmd', '--json'], {
        cwd: dir,
      });
      expect(ran.code).toBe(0);
      expect((JSON.parse(ran.stdout) as Report).files.map(f => f.file)).toEqual(
        ['a.mmd', 'x/b.mmd', 'x/y/z/c.mmd']
      );
    }
  });
});

describe('the command line', () => {
  it('exits with 2 for a bad flag, in both runtimes', () => {
    for (const runtime of RUNTIMES) {
      const ran = drawsmith(runtime, ['render', 'a.mmd', '--colour', 'red'], {
        cwd: work,
      });
      expect(ran.code).toBe(2);
      expect(ran.stderr).toBe(
        'drawsmith: Unknown option --colour. See drawsmith render --help.\n'
      );
      expect(ran.stdout).toBe('');
    }
  });

  it('prints help and the version', () => {
    const help = drawsmith('node', ['layout', '--help'], { cwd: work });
    expect(help.code).toBe(0);
    expect(help.stdout).toMatch(/^drawsmith layout: /);
    const version = drawsmith('bun', ['--version'], { cwd: work });
    expect(version.stdout).toMatch(/^\d+\.\d+\.\d+\n$/);
  });

  // Starts the command about twenty times, side by side; each run alone
  // is held to RUN_LIMIT_MS, so a hang still fails, by name.
  it('loads a pack from every form of module, the same in Node and Bun', {
    timeout: 60_000,
  }, async () => {
    const dir = folder('packs');
    const body = (typed: boolean): string =>
      `const hex${typed ? ': { name: string; [key: string]: unknown }' : ''} = {
  name: 'custom:hex',
  size: { w: 120, h: 60 },
  standIn: 'hexagon',
  outline: (w${typed ? ': number' : ''}, h${typed ? ': number' : ''}) =>
    \`M10,0 H\${w - 10} L\${w},\${h / 2} L\${w - 10},\${h} H10 L0,\${h / 2} Z\`,
  parts: (w${typed ? ': number' : ''}) => [
    { type: 'path', d: \`M10,0 H\${w - 10} V12 H10 Z\`, paint: 'solid', opacity: 0.25 },
  ],
};
`;
    mkdirSync(join(dir, 'esm'));
    mkdirSync(join(dir, 'cjs'));
    writeFileSync(join(dir, 'esm', 'package.json'), '{ "type": "module" }\n');
    writeFileSync(join(dir, 'cjs', 'package.json'), '{ "type": "commonjs" }\n');
    const forms: Record<string, string> = {
      'pack.mjs': `${body(false)}export default { shapes: [hex] };\n`,
      'named.mjs': `${body(false)}export const pack = { shapes: [hex] };\n`,
      'esm/pack.js': `${body(false)}export default { shapes: [hex] };\n`,
      'pack.cjs': `${body(false)}module.exports = { shapes: [hex] };\n`,
      'named.cjs': `${body(false)}exports.pack = { shapes: [hex] };\n`,
      'cjs/pack.js': `${body(false)}module.exports = { shapes: [hex] };\n`,
      'pack.ts': `${body(true)}export default { shapes: [hex] };\n`,
      'pack.mts': `${body(true)}export const pack = { shapes: [hex] };\n`,
    };
    for (const [name, text] of Object.entries(forms))
      writeFileSync(join(dir, name), text);
    writeFileSync(
      join(dir, 'hex.json'),
      '{ "version": 1, "nodes": [{ "id": "a", "shape": "custom:hex", "label": "A" }], "edges": [] }\n'
    );
    // Node reads TypeScript only where it strips types without a flag.
    const nodeReadsTypes =
      spawnSync('node', ['-p', 'process.features.typescript'], {
        encoding: 'utf8',
      }).stdout.trim() === 'strip';
    const runs: { runtime: Runtime; name: string; out: string }[] = [];
    for (const runtime of RUNTIMES)
      for (const name of Object.keys(forms)) {
        if (runtime === 'node' && /\.m?ts$/.test(name) && !nodeReadsTypes)
          continue;
        runs.push({
          runtime,
          name,
          out: join(dir, `out-${runtime}-${name.replace(/\W/g, '-')}`),
        });
      }
    // Each runtime's refusals and plain runs go with the packs.
    const others = RUNTIMES.flatMap(runtime => [
      () =>
        drawsmithLater(
          runtime,
          ['check', 'hex.json', '--pack', 'nowhere.mjs'],
          {
            cwd: dir,
          }
        ),
      () =>
        drawsmithLater(
          runtime,
          [
            'render',
            'hex.json',
            '--out',
            join(dir, `plain-${runtime}`),
            '--json',
          ],
          { cwd: dir }
        ),
      () =>
        drawsmithLater(
          runtime,
          ['convert', 'hex.json', '--to', 'mermaid', '--pack', 'pack.cjs'],
          { cwd: dir }
        ),
    ]);
    const all = await inTurn(
      [
        ...runs.map(
          r => () =>
            drawsmithLater(
              r.runtime,
              [
                'render',
                'hex.json',
                '--out',
                r.out,
                '--pack',
                r.name,
                '--json',
              ],
              { cwd: dir }
            )
        ),
        ...others,
      ],
      Math.max(2, Math.min(6, availableParallelism() - 1))
    );
    const drawn = new Set<string>();
    runs.forEach(({ runtime, name, out }, i) => {
      const ran = all[i] as Ran;
      expect([runtime, name, ran.stderr]).toEqual([runtime, name, '']);
      expect(ran.code).toBe(0);
      expect((JSON.parse(ran.stdout) as Report).files[0]?.problems).toEqual([]);
      const svg = readFileSync(join(out, 'hex.svg'), 'utf8');
      expect(svg).toContain('data-drawsmith-shape="custom:hex"');
      expect(svg).toContain('opacity="0.25"');
      drawn.add(svg);
    });
    expect(runs.length).toBeGreaterThanOrEqual(14);
    expect(drawn.size).toBe(1);

    RUNTIMES.forEach((_, k) => {
      const [missing, without, mermaid] = all.slice(
        runs.length + 3 * k,
        runs.length + 3 * k + 3
      ) as [Ran, Ran, Ran];
      expect(missing.code).toBe(2);
      expect(missing.stderr).toMatch(
        /^drawsmith: Cannot load the pack nowhere\.mjs: /
      );
      expect(
        (JSON.parse(without.stdout) as Report).files[0]?.problems.map(
          p => p.code
        )
      ).toEqual(['shape-not-drawn']);
      expect(mermaid.code).toBe(0);
      expect(mermaid.stdout).toContain('  a{{A}}\n');
    });
  });

  it('reads standard input and writes standard output', () => {
    const flow = 'flowchart LR\n  a[Start] --> b[End]\n';
    const outs = RUNTIMES.map(runtime => {
      const ran = drawsmith(
        runtime,
        ['render', '-', '--colors', 'dark', '-q'],
        {
          cwd: work,
          input: flow,
        }
      );
      expect(ran.code).toBe(0);
      expect(ran.stderr).toBe('');
      return ran.stdout;
    });
    expect(outs[0]).toMatch(/^<svg [\s\S]*<\/svg>$/);
    expect(outs[1]).toBe(outs[0]);
    const doc = drawsmith('node', ['convert', '-', '--to', 'json', '-q'], {
      cwd: work,
      input: flow,
    });
    expect(
      JSON.parse(doc.stdout).nodes.map((n: { id: string }) => n.id)
    ).toEqual(['a', 'b']);
  });
});

/** Ids the Mermaid import makes up for what Mermaid leaves unnamed. */
const MINTED =
  /^(link|note|note-link|message|fragment|activation|box|subgraph|node):\d+$/;

/**
 * The nodes and edges of a document, as counts and as the ids and ends
 * that do not depend on made-up ids: a trip through Mermaid may give an
 * unnamed note, fragment or bar a new made-up id, and edges their own.
 */
function shape(path: string): {
  nodes: number;
  edges: number;
  named: string[];
  ends: string[];
} {
  const doc = JSON.parse(readFileSync(path, 'utf8')) as {
    nodes: { id: string }[];
    edges: { from: string; to: string }[];
  };
  const fixed = (id: string): boolean =>
    !MINTED.test(id) && doc.nodes.some(n => n.id === id);
  return {
    nodes: doc.nodes.length,
    edges: doc.edges.length,
    named: doc.nodes
      .map(n => n.id)
      .filter(fixed)
      .sort(),
    ends: doc.edges
      .filter(e => fixed(e.from) && fixed(e.to))
      .map(e => `${e.from} -> ${e.to}`)
      .sort(),
  };
}

describe('convert there and back', () => {
  // Converts the corpus three times.
  it('keeps the nodes and edges of every Mermaid file', {
    timeout: 60_000,
  }, () => {
    const one = folder('convert/one');
    const two = folder('convert/two');
    const three = folder('convert/three');
    const run = (args: string[]): void => {
      const ran = drawsmith('node', [...args, '-q'], { cwd: CORPUS });
      expect(
        ran.stderr.split('\n').filter(l => l.includes(': error: '))
      ).toEqual(
        // The one corpus file with nothing to draw.
        args.includes('mermaid/**/*.mmd')
          ? [
              'mermaid/messy/er-lines-under-flowchart.mmd: error: There is nothing to draw. [empty]',
            ]
          : []
      );
    };
    run(['convert', 'mermaid/**/*.mmd', '--to', 'json', '--out', one]);
    run(['convert', `${one}/**/*.json`, '--to', 'mermaid', '--out', two]);
    run(['convert', `${two}/**/*.mmd`, '--to', 'json', '--out', three]);
    const firsts = Object.keys(tree(one));
    expect(firsts.length).toBeGreaterThan(40);
    for (const name of firsts) {
      // The concurrent regions of this state diagram are drawn in one frame,
      // so a trip through Mermaid gives one start where there were two;
      // write/round-trip.test.ts in core allows the same difference.
      if (name === 'state/media-player-concurrent.drawsmith.json') continue;
      expect(shape(join(three, name)), name).toEqual(shape(join(one, name)));
    }
  });

  it('keeps the nodes and edges of the corpus documents, except what Mermaid cannot hold', {
    timeout: 60_000,
  }, () => {
    const two = folder('convert-json/two');
    const three = folder('convert-json/three');
    const there = drawsmith(
      'node',
      ['convert', 'json/**/*.json', '--to', 'mermaid', '--out', two, '--json'],
      { cwd: CORPUS }
    );
    expect(there.code).toBe(0);
    const back = drawsmith(
      'node',
      ['convert', `${two}/**/*.mmd`, '--to', 'json', '--out', three, '-q'],
      { cwd: CORPUS }
    );
    expect(back.code).toBe(0);
    const files = (JSON.parse(there.stdout) as Report).files;
    expect(files.length).toBeGreaterThan(20);
    for (const f of files) {
      const was = JSON.parse(readFileSync(join(CORPUS, f.file), 'utf8')) as {
        nodes: { id: string }[];
        edges: { id: string }[];
      };
      // toMermaid names everything it leaves out, one warning each.
      const skipped = new Set(
        f.problems.filter(p => p.code === 'skipped').map(p => p.id)
      );
      const name = f.file
        .replace(/^json\//, '')
        .replace(/\.json$/, '.drawsmith.json');
      const now = JSON.parse(readFileSync(join(three, name), 'utf8')) as {
        nodes: unknown[];
        edges: unknown[];
      };
      expect(now.nodes.length, f.file).toBe(
        was.nodes.filter(n => !skipped.has(n.id)).length
      );
      expect(now.edges.length, f.file).toBe(
        was.edges.filter(e => !skipped.has(e.id)).length
      );
    }
  });
});

describe('layout', () => {
  it('writes positions once, and a second run changes nothing', {
    timeout: 60_000,
  }, () => {
    const dir = folder('layout');
    cpSync(join(CORPUS, 'json'), dir, { recursive: true });
    const before = tree(dir);
    const first = drawsmith(
      'node',
      ['layout', '**/*.json', '--write', '--json'],
      {
        cwd: dir,
      }
    );
    expect(first.code).toBe(0);
    const once = tree(dir);
    expect(once).not.toEqual(before);
    const firstReport = JSON.parse(first.stdout) as Report;
    for (const f of firstReport.files)
      if (f.status === 'unchanged')
        expect(once[f.file], f.file).toBe(before[f.file]);

    for (const runtime of RUNTIMES) {
      const again = drawsmith(
        runtime,
        ['layout', '**/*.json', '--write', '--json'],
        {
          cwd: dir,
        }
      );
      expect(again.code).toBe(0);
      const report = JSON.parse(again.stdout) as Report;
      expect(report.files.every(f => f.status === 'unchanged')).toBe(true);
      expect(tree(dir)).toEqual(once);
    }
    // What was written is still valid, and draws.
    expect(
      drawsmith('node', ['check', '**/*.json', '-q'], { cwd: dir }).code
    ).toBe(0);
  });

  it('gives the same positions in Node and Bun', () => {
    const outs = RUNTIMES.map(runtime => {
      const dir = folder(`layout-${runtime}`);
      writeFileSync(
        join(dir, 'flow.mmd'),
        readFileSync(join(CORPUS, 'mermaid/flowchart/architecture.mmd'))
      );
      const ran = drawsmith(
        runtime,
        ['layout', 'flow.mmd', '--out', 'out', '-q'],
        {
          cwd: dir,
        }
      );
      expect(ran.code).toBe(0);
      return readFileSync(join(dir, 'out/flow.drawsmith.json'), 'utf8');
    });
    expect(outs[1]).toBe(outs[0]);
    expect(outs[0]).toMatch(/"x": \d+,\n\s+"y": \d+/);
  });
});

/** A file of three pages: links between two of them and to one that is
 *  not there, and a third with no name. */
const PAGES = {
  version: 1,
  pages: [
    {
      id: 'overview',
      name: 'Overview',
      doc: {
        version: 1,
        nodes: [
          { id: 'a', label: 'Start', link: '#page=details' },
          { id: 'b', label: 'Gone', link: '#page=nope' },
        ],
        edges: [{ id: 'e', from: 'a', to: 'b' }],
      },
    },
    {
      id: 'details',
      name: 'Details',
      doc: {
        version: 1,
        nodes: [{ id: 'x', label: 'Back', link: '#page=overview' }],
        edges: [],
      },
    },
    {
      id: 'page:3',
      doc: { version: 1, nodes: [{ id: 'q', label: 'Third' }], edges: [] },
    },
  ],
};
const PAGES_TEXT = `${JSON.stringify(PAGES, null, 2)}\n`;

describe('files of pages', () => {
  it('renders a file per page, the same in Node and Bun', () => {
    const trees: Record<string, string>[] = [];
    for (const runtime of RUNTIMES) {
      const dir = folder(`pages-render-${runtime}`);
      writeFileSync(join(dir, 'flow.drawsmith'), PAGES_TEXT);
      writeFileSync(join(dir, 'other.json'), PAGES_TEXT);
      const ran = drawsmith(
        runtime,
        ['render', 'flow.drawsmith', 'other.json', '--colors', 'light,dark'],
        { cwd: dir }
      );
      expect(ran.code).toBe(0);
      trees.push(tree(dir));
    }
    expect(Object.keys(trees[0] as object)).toEqual([
      'flow.Details.dark.svg',
      'flow.Details.light.svg',
      'flow.Overview.dark.svg',
      'flow.Overview.light.svg',
      'flow.drawsmith',
      'flow.page-3.dark.svg',
      'flow.page-3.light.svg',
      'other.Details.dark.svg',
      'other.Details.light.svg',
      'other.Overview.dark.svg',
      'other.Overview.light.svg',
      'other.json',
      'other.page-3.dark.svg',
      'other.page-3.light.svg',
    ]);
    expect(trees[1]).toEqual(trees[0]);
  });

  it('picks one page by its id, name or place, and fails on one not there', () => {
    const dir = folder('pages-pick');
    writeFileSync(join(dir, 'flow.drawsmith'), PAGES_TEXT);
    const svgs = ['details', 'Details', '2'].map(page => {
      const ran = drawsmith(
        'node',
        ['render', '-', '--page', page, '--colors', 'light'],
        { cwd: dir, input: PAGES_TEXT }
      );
      expect(ran.code).toBe(0);
      return ran.stdout;
    });
    expect(svgs[1]).toBe(svgs[0]);
    expect(svgs[2]).toBe(svgs[0]);
    expect(svgs[0]).toContain('Back');
    const missing = drawsmith(
      'node',
      ['render', 'flow.drawsmith', '--page', 'gone', '--json'],
      { cwd: dir }
    );
    expect(missing.code).toBe(1);
    const report = JSON.parse(missing.stdout) as Report;
    expect(report.files[0]?.problems.map(p => p.code)).toEqual(['no-page']);
    // standard output holds one picture
    const all = drawsmith('node', ['render', '-', '--colors', 'light'], {
      cwd: dir,
      input: PAGES_TEXT,
    });
    expect(all.code).toBe(1);
    expect(all.stderr).toContain('[page-needed]');
  });

  it('writes one PDF of every page, the same bytes in Node and Bun', () => {
    const pdfs = RUNTIMES.map(runtime => {
      const dir = folder(`pages-pdf-${runtime}`);
      writeFileSync(join(dir, 'flow.drawsmith'), PAGES_TEXT);
      const ran = drawsmith(
        runtime,
        [
          'render',
          'flow.drawsmith',
          '--to',
          'pdf',
          '--colors',
          'light',
          '--json',
        ],
        { cwd: dir }
      );
      expect(ran.code).toBe(0);
      const report = JSON.parse(ran.stdout) as Report;
      expect(report.files[0]?.outputs).toEqual(['flow.pdf']);
      expect(report.files[0]?.problems).toEqual([
        expect.objectContaining({
          code: 'page-link-missing',
          page: 'overview',
        }),
      ]);
      return readFileSync(join(dir, 'flow.pdf'));
    });
    expect(pdfs[1]?.equals(pdfs[0] as Buffer)).toBe(true);
    const text = (pdfs[0] as Buffer).toString('latin1');
    expect(text).toContain('/Count 3');
    expect(text).toContain('/Title (Overview)');
  });

  it('checks every page and names the page in each problem', () => {
    const dir = folder('pages-check');
    const bad = structuredClone(PAGES);
    (bad.pages[1]?.doc.nodes[0] as Record<string, unknown>).shape = 'blob';
    writeFileSync(join(dir, 'flow.drawsmith'), JSON.stringify(bad, null, 2));
    writeFileSync(join(dir, 'good.drawsmith'), PAGES_TEXT);
    for (const runtime of RUNTIMES) {
      const ran = drawsmith(runtime, ['check', '*.drawsmith', '--json'], {
        cwd: dir,
      });
      expect(ran.code).toBe(1);
      const report = JSON.parse(ran.stdout) as Report;
      expect(report.files.map(f => f.status)).toEqual(['failed', 'ok']);
      expect(report.files[0]?.problems).toEqual([
        expect.objectContaining({
          code: 'invalid-shape',
          path: 'pages[1].doc.nodes[0].shape',
          page: 'details',
          line: expect.any(Number),
        }),
      ]);
    }
    const human = drawsmith('node', ['check', 'flow.drawsmith'], { cwd: dir });
    expect(human.stderr).toMatch(
      /flow\.drawsmith:\d+:\d+: error: page "details": pages\[1\]\.doc\.nodes\[0\]\.shape: /
    );
  });

  it('converts a file to draw.io and back, and to Mermaid a text a page', () => {
    const dir = folder('pages-convert');
    writeFileSync(join(dir, 'flow.drawsmith'), PAGES_TEXT);
    const drawio = drawsmith(
      'node',
      ['convert', 'flow.drawsmith', '--to', 'drawio', '--out', 'out'],
      { cwd: dir }
    );
    expect(drawio.code).toBe(0);
    const xml = readFileSync(join(dir, 'out', 'flow.drawio'), 'utf8');
    expect(xml.match(/<diagram /g)).toHaveLength(3);
    const back = drawsmith(
      'bun',
      ['convert', 'out/flow.drawio', '--to', 'json', '--out', 'back'],
      { cwd: dir }
    );
    expect(back.code).toBe(0);
    const file = JSON.parse(
      readFileSync(join(dir, 'back', 'flow.drawsmith'), 'utf8')
    ) as { pages: { id: string; doc: { nodes: { link?: string }[] } }[] };
    expect(file.pages.map(p => p.id)).toEqual([
      'overview',
      'details',
      'page:3',
    ]);
    expect(file.pages[0]?.doc.nodes[0]?.link).toBe('#page=details');
    const one = drawsmith(
      'node',
      ['convert', 'out/flow.drawio', '--to', 'json', '--page', 'Details'],
      { cwd: dir }
    );
    expect(one.code).toBe(0);
    expect(JSON.parse(one.stdout).nodes[0].label).toBe('Back');
    const mermaid = drawsmith(
      'node',
      ['convert', 'flow.drawsmith', '--to', 'mermaid', '--out', 'mmd'],
      { cwd: dir }
    );
    expect(mermaid.code).toBe(0);
    expect(readdirSync(join(dir, 'mmd')).sort()).toEqual([
      'flow.Details.mmd',
      'flow.Overview.mmd',
      'flow.page-3.mmd',
    ]);
    const same = drawsmith(
      'node',
      ['convert', 'flow.drawsmith', '--to', 'json'],
      {
        cwd: dir,
      }
    );
    expect(same.code).toBe(1);
    expect(same.stderr).toContain('[same-kind]');
  });

  it('writes places into each page and changes nothing else', () => {
    const dir = folder('pages-layout');
    writeFileSync(join(dir, 'flow.drawsmith'), PAGES_TEXT);
    const first = drawsmith('node', ['layout', 'flow.drawsmith', '--write'], {
      cwd: dir,
    });
    expect(first.code).toBe(0);
    const text = readFileSync(join(dir, 'flow.drawsmith'), 'utf8');
    const laid = JSON.parse(text) as typeof PAGES;
    for (const page of laid.pages)
      for (const node of page.doc.nodes as { x?: number }[])
        expect(typeof node.x).toBe('number');
    // only places were added: taking them out gives the text back
    expect(text.replace(/,\n\s*"x": \d+,\n\s*"y": \d+/g, '')).toBe(PAGES_TEXT);
    const again = drawsmith('bun', ['layout', 'flow.drawsmith', '--write'], {
      cwd: dir,
    });
    expect(again.code).toBe(0);
    expect(readFileSync(join(dir, 'flow.drawsmith'), 'utf8')).toBe(text);
  });
});
