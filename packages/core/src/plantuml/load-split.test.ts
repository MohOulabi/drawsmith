import { describe, expect, it } from 'vitest';

import { here } from '../schema/test-files';

/* A page that imports only `loadPlantUML`: bundled by Bun with code
   splitting, as a bundler builds such a page, what it loads at first holds
   no type's reader, and what it loads for a sequence diagram holds the
   sequence reader and no other. */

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

function bundlePage(): Record<string, Built> {
  const load = here('../plantuml/load.ts');
  const script = `
    const fs = await import('node:fs');
    const os = await import('node:os');
    const path = await import('node:path');
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'drawsmith-page-'));
    const page = path.join(dir, 'page.js');
    fs.writeFileSync(page, 'import { loadPlantUML } from ' + ${JSON.stringify(JSON.stringify(load))} + ';\\nexport const read = text => loadPlantUML(text);\\n');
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

function loadedWith(files: Record<string, Built>, start: string): string[] {
  const seen = new Set<string>();
  const queue = [start];
  for (let name = queue.shift(); name; name = queue.shift()) {
    if (seen.has(name)) continue;
    seen.add(name);
    for (const m of (files[name]?.text ?? '').matchAll(
      /(?:from|import)\s*"\.\/([^"]+)"/g
    ))
      queue.push(m[1] as string);
  }
  return [...seen];
}

function loadedLater(text: string): string[] {
  return [...text.matchAll(/import\("\.\/([^"]+)"\)/g)].map(
    m => m[1] as string
  );
}

function modules(files: Record<string, Built>, names: string[]): string[] {
  const out: string[] = [];
  for (const name of names)
    for (const m of (files[name]?.text ?? '').matchAll(
      /^\/\/ .*?(src\/[^\s]+)$/gm
    ))
      out.push(m[1] as string);
  return out.sort();
}

/** Each reader and the files that belong to it alone. */
const READERS: Record<string, string[]> = {
  sequence: ['src/plantuml/sequence.ts', 'src/mermaid/sequence.ts'],
  class: ['src/plantuml/class.ts', 'src/mermaid/class.ts'],
  activity: ['src/plantuml/activity.ts'],
  state: ['src/plantuml/state.ts', 'src/mermaid/state.ts'],
  boxes: ['src/plantuml/boxes.ts'],
  er: ['src/plantuml/er.ts', 'src/mermaid/er.ts'],
  tree: ['src/plantuml/tree.ts', 'src/mermaid/mindmap.ts'],
};

describe('a page that reads only PlantUML sequence diagrams', () => {
  const files = bundlePage();
  const entry = Object.keys(files).find(
    n => files[n]?.kind === 'entry-point'
  ) as string;
  const first = loadedWith(files, entry);
  const later = first.flatMap(n => loadedLater(files[n]?.text ?? ''));
  const sequence = later.find(n =>
    modules(files, loadedWith(files, n)).includes(
      'src/plantuml/read/sequence.ts'
    )
  );

  it('loads no reader before a diagram is found', () => {
    const loaded = modules(files, first);
    expect(loaded).toContain('src/plantuml/load.ts');
    expect(loaded).toContain('src/plantuml/detect.ts');
    for (const own of Object.values(READERS))
      for (const file of own) expect(loaded).not.toContain(file);
  });

  it('has one file to load later for each reader', () => {
    expect(later).toHaveLength(Object.keys(READERS).length);
  });

  it('loads the sequence reader for a sequence diagram, and no other', () => {
    expect(sequence).toBeDefined();
    const loaded = modules(files, [
      ...first,
      ...loadedWith(files, sequence as string),
    ]);
    for (const file of READERS.sequence as string[])
      expect(loaded).toContain(file);
    for (const [name, own] of Object.entries(READERS))
      if (name !== 'sequence')
        for (const file of own) expect(loaded).not.toContain(file);
  });
});
