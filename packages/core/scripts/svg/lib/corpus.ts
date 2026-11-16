// Every JSON document in the corpus, as pipeline inputs, sorted by path.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import type { DiagramDoc } from '../../../src/model/types.ts';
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

/** The Mermaid flowcharts, architecture, sequence, class, ER and state
 *  diagrams and mind maps of the corpus, and the messy sequence diagram wrapped in prose,
 *  as name and text. */
export function mermaidSources(): { name: string; text: string }[] {
  const files = [
    ...[
      'flowchart',
      'architecture',
      'sequence',
      'class',
      'er',
      'state',
      'mindmap',
      'timeline',
      'requirement',
      'c4',
      'journey',
      'kanban',
    ].flatMap(dir => list(join(MERMAID, dir), '.mmd')),
    join(MERMAID, 'messy', 'sequence-with-explanations.mmd'),
  ];
  return files.map(file => ({
    name: relative(MERMAID, file),
    text: readFileSync(file, 'utf8'),
  }));
}

export function corpusInputs(): Input[] {
  return list(CORPUS).map(file => {
    const doc: DiagramDoc = JSON.parse(readFileSync(file, 'utf8'));
    const sequence =
      doc.kind === 'sequence' || doc.nodes.some(n => n.shape === 'lifeline');
    return { name: relative(CORPUS, file), doc, ...(sequence && { sequence }) };
  });
}
