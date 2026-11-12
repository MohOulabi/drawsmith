/* A document for the keeper's tests and the determinism check: the
   300-table ERD from the stress corpus with the positions the real chain
   gave it (read from the keeper's fixture, written by
   scripts/arrange/fixtures.ts), and ten new tables without positions,
   each with a foreign key from an old table. */

import type { DiagramDoc, DiagramNode } from '../model/types';
import { here, readText } from '../schema/test-files';

const CORPUS = here('../../../../corpus');

/** The 300-table ERD with the positions the real chain gave it (from the
 *  keeper's fixture), and ten new tables with foreign keys to old ones. */
export function erdWithTen(): DiagramDoc {
  const base = JSON.parse(
    readText(`${CORPUS}/stress/erd-300.json`)
  ) as DiagramDoc;
  const at = new Map<string, [number, number]>();
  for (const line of readText(
    here('../arrange/__fixtures__/erd-300.jsonl')
  ).split('\n')) {
    if (!line) continue;
    const l = JSON.parse(line) as { box?: string; at?: number[] };
    if (l.box && l.at) at.set(l.box, [l.at[0] as number, l.at[1] as number]);
  }
  const nodes: DiagramNode[] = base.nodes.map(n => {
    const p = at.get(n.id) as [number, number];
    return { ...n, x: p[0], y: p[1] };
  });
  const edges = [...base.edges];
  for (let i = 0; i < 10; i++) {
    const like = base.nodes[(i * 37) % base.nodes.length] as DiagramNode;
    const from = base.nodes[(i * 29 + 7) % base.nodes.length] as DiagramNode;
    nodes.push({
      id: `added_${i}`,
      label: `added_${i}`,
      shape: 'rect',
      ...(like.compartments && { compartments: like.compartments }),
    });
    edges.push({ id: `added_link_${i}`, from: from.id, to: `added_${i}` });
  }
  return { ...base, nodes, edges };
}
