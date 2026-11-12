// Every JSON document in the corpus, as pipeline inputs, sorted by path.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import type { Input } from './pipeline.ts';

const CORPUS = join(
  import.meta.dir,
  '..',
  '..',
  '..',
  '..',
  '..',
  'corpus',
  'json'
);

function list(dir: string, suffix = '.json'): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir).sort()) {
    const file = join(dir, name);
    if (statSync(file).isDirectory()) out.push(...list(file, suffix));
    else if (name.endsWith(suffix)) out.push(file);
  }
  return out;
}

const MERMAID = join(CORPUS, '..', 'mermaid');

/** The Mermaid flowcharts and architecture diagrams of the corpus, as
 *  name and text, sorted by path. */
export function mermaidSources(): { name: string; text: string }[] {
  return ['flowchart', 'architecture'].flatMap(dir =>
    list(join(MERMAID, dir), '.mmd').map(file => ({
      name: relative(MERMAID, file),
      text: readFileSync(file, 'utf8'),
    }))
  );
}

export function corpusInputs(): Input[] {
  return list(CORPUS).map(file => ({
    name: relative(CORPUS, file),
    doc: JSON.parse(readFileSync(file, 'utf8')),
  }));
}
