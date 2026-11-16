import { describe, expect, it } from 'vitest';

import { here } from '../schema/test-files';

/* A page that imports only `loadMermaid` and draws a flowchart: bundled by
   Bun with code splitting, as a bundler builds such a page, what it loads
   at first holds no type's reader, and what it loads for a flowchart holds
   the flowchart's reader and no other type's. */

interface ChildProcess {
  spawnSync(
    command: string,
    args: string[],
    options: { encoding: 'utf8'; maxBuffer: number }
  ): { status: number | null; stdout: string; stderr: string; error?: Error };
}

const CHILD: string = 'node:child_process';
const child = (await import(CHILD)) as ChildProcess;

interface Built {
  kind: string;
  text: string;
}

/** Bundles the page in Bun and returns its files by name. */
function bundlePage(): Record<string, Built> {
  const load = here('../mermaid/load.ts');
  const script = `
    const fs = await import('node:fs');
    const os = await import('node:os');
    const path = await import('node:path');
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'drawsmith-page-'));
    const page = path.join(dir, 'page.js');
    fs.writeFileSync(page, 'import { loadMermaid } from ' + ${JSON.stringify(JSON.stringify(load))} + ';\\nexport const read = text => loadMermaid(text);\\n');
    const built = await Bun.build({ entrypoints: [page], splitting: true, target: 'browser', outdir: path.join(dir, 'out') });
    const files = {};
    for (const o of built.outputs) files[path.basename(o.path)] = { kind: o.kind, text: await o.text() };
    fs.rmSync(dir, { recursive: true, force: true });
    if (!built.success) throw new Error(built.logs.join('\\n'));
    process.stdout.write(JSON.stringify(files));
  `;
  const run = child.spawnSync('bun', ['-e', script], {
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  });
  if (run.error) throw run.error;
  if (run.status !== 0) throw new Error(run.stderr);
  return JSON.parse(run.stdout) as Record<string, Built>;
}

/** The files a file loads before it runs: itself and its static imports,
 *  and theirs. */
function loadedWith(files: Record<string, Built>, start: string): string[] {
  const seen = new Set<string>();
  const queue = [start];
  for (let name = queue.shift(); name; name = queue.shift()) {
    if (seen.has(name)) continue;
    seen.add(name);
    const text = files[name]?.text ?? '';
    for (const m of text.matchAll(/(?:from|import)\s*"\.\/([^"]+)"/g))
      queue.push(m[1] as string);
  }
  return [...seen];
}

/** The files a file may load later, by dynamic import. */
function loadedLater(text: string): string[] {
  return [...text.matchAll(/import\("\.\/([^"]+)"\)/g)].map(
    m => m[1] as string
  );
}

/** The source modules in some files, by the comment Bun writes before each
 *  module when it does not minify: `src/mermaid/flowchart.ts`. */
function modules(files: Record<string, Built>, names: string[]): string[] {
  const out: string[] = [];
  for (const name of names)
    for (const m of (files[name]?.text ?? '').matchAll(
      /^\/\/ .*?(src\/[^\s]+)$/gm
    ))
      out.push(m[1] as string);
  return out.sort();
}

const TYPES = [
  'flowchart',
  'sequence',
  'architecture',
  'class',
  'er',
  'state',
  'mindmap',
  'requirement',
  'timeline',
  'c4',
  'journey',
  'kanban',
];

/** Every file that belongs to one type's reader alone. */
function readerOf(type: string): string[] {
  return [
    `src/mermaid/${type}.ts`,
    `src/mermaid/read/${type}.ts`,
    `src/mermaid-parser/${type}.ts`,
  ];
}

describe('a page that reads only flowcharts', () => {
  const files = bundlePage();
  const entry = Object.keys(files).find(
    name => files[name]?.kind === 'entry-point'
  ) as string;
  const first = loadedWith(files, entry);
  const later = first.flatMap(name => loadedLater(files[name]?.text ?? ''));
  const flowchart = later.find(name =>
    modules(files, loadedWith(files, name)).includes(
      'src/mermaid/read/flowchart.ts'
    )
  );

  it('loads no reader before a header is seen', () => {
    const loaded = modules(files, first);
    expect(loaded).toContain('src/mermaid/load.ts');
    expect(loaded).toContain('src/mermaid-parser/scan.ts');
    for (const type of TYPES)
      for (const file of readerOf(type)) expect(loaded).not.toContain(file);
  });

  it('has one file to load later for each type', () => {
    expect(later).toHaveLength(TYPES.length);
  });

  it("loads the flowchart's reader for a flowchart, and no other type's", () => {
    expect(flowchart).toBeDefined();
    const loaded = modules(files, [
      ...first,
      ...loadedWith(files, flowchart as string),
    ]);
    for (const file of readerOf('flowchart')) {
      // The flowchart's parser holds parts every parser uses, so it may be
      // shared; it must be there either way.
      expect(loaded).toContain(file);
    }
    for (const type of TYPES.filter(t => t !== 'flowchart'))
      for (const file of readerOf(type)) expect(loaded).not.toContain(file);
  });
});
