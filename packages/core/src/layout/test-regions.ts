/* What the region tests share: the corpus diagrams whose own rule seats
   their nodes, read as a page reads them, and a geometry moved by an
   origin as layout moves a region's. */

import { coerceDoc } from '../coerce';
import type { EdgePath, Geometry, NodeBox, Rect } from '../geometry/types';
import { fromMermaid } from '../mermaid/from-mermaid';
import { editingOf } from '../model/editing';
import { docTree, isRadialDoc } from '../model/tree-doc';
import type { DiagramDoc, Point } from '../model/types';
import { here, listFiles, readText } from '../schema/test-files';
import { shapeRegistry } from '../shapes/registry';
import { measure } from '../svg/measure/measure';
import { DEFAULT_FACES } from '../text/faces/default';
import { createTableMeasurer } from '../text/measure';
import { finish } from './finish';

const CORPUS = here('../../../../corpus');

/** What sizing is given in these tests. */
export const MEASURE_OPTIONS = {
  shapes: shapeRegistry(),
  measurer: createTableMeasurer(DEFAULT_FACES),
};

function read(file: string): DiagramDoc | undefined {
  const text = readText(file);
  if (file.endsWith('.json')) return coerceDoc(JSON.parse(text)).doc;
  const out = fromMermaid(text);
  return out.status === 'ok' ? out.doc : undefined;
}

/** Every corpus diagram whose own rule seats its nodes (a mind map, a
 *  sequence diagram), by its path in the corpus. */
export function seatedCorpus(): (readonly [string, DiagramDoc])[] {
  return [
    ...listFiles(`${CORPUS}/mermaid`, '.mmd'),
    ...listFiles(`${CORPUS}/json`, '.json'),
  ].flatMap(file => {
    const doc = read(file);
    return doc && !editingOf(doc, null).byPosition
      ? [[file.slice(CORPUS.length + 1), doc] as const]
      : [];
  });
}

/** `doc` measured as these tests measure it. */
export function sizesOf(doc: DiagramDoc) {
  return measure(doc, MEASURE_OPTIONS);
}

function moved<T extends Rect>(r: T, by: Point): T {
  return { ...r, x: r.x + by.x, y: r.y + by.y };
}

/** Where a region's frame starts in the whole document's drawing: the
 *  centre of a mind map's first root, the origin for any other. */
export function frameStart(doc: DiagramDoc, g: Geometry): Point {
  if (!isRadialDoc(doc, null)) return { x: 0, y: 0 };
  const root = docTree(doc).roots[0];
  const box = g.nodes.find(n => n.id === root);
  return box ? { x: box.x + box.w / 2, y: box.y + box.h / 2 } : { x: 0, y: 0 };
}

/** The whole document's drawing `g` where its region with origin `origin`
 *  draws it. */
export function asPlaced(
  doc: DiagramDoc,
  g: Geometry,
  origin: Point
): Geometry {
  const start = frameStart(doc, g);
  return shifted(g, { x: origin.x - start.x, y: origin.y - start.y });
}

/** `g` moved by `by`, rounded as layout rounds, without its regions. */
export function shifted(g: Geometry, by: Point): Geometry {
  const node = (n: NodeBox): NodeBox => {
    const out = moved(n, by);
    if (n.sections) out.sections = n.sections.map(y => y + by.y);
    return out;
  };
  const edge = (e: EdgePath): EdgePath => {
    const out: EdgePath = {
      ...e,
      points: e.points.map(p => ({ x: p.x + by.x, y: p.y + by.y })),
    };
    if (e.label) out.label = moved(e.label, by);
    if (e.fromLabel) out.fromLabel = moved(e.fromLabel, by);
    if (e.toLabel) out.toLabel = moved(e.toLabel, by);
    return out;
  };
  return finish({
    nodes: g.nodes.map(node),
    groups: g.groups.map(r => moved(r, by)),
    edges: g.edges.map(edge),
  });
}
