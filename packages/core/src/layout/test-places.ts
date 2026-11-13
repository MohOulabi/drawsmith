/* For tests: the rule that a fresh layout and a drawing from the places it
   gives agree. A document is laid out afresh; the whole-unit place of every
   node is written into it, as an editor or the command line writes them,
   and so are the bounds of a frame that had bounds of its own; then it is
   laid out again from those places. Each frame must come out with the same
   box both times, and neither drawing may have a frame over a frame that
   is neither inside it nor round it, or over a node that is not its
   member. */

import { mulberry32 } from '../coerce/test-docs';
import type { Geometry, Rect, Sizes } from '../geometry/types';
import { fromMermaid } from '../mermaid/from-mermaid';
import type { DiagramDoc, Direction, Id } from '../model/types';
import { here, listFiles, readText } from '../schema/test-files';
import { defaultShapeRegistry } from '../shapes/registry';
import { measure } from '../svg/measure/measure';
import { DEFAULT_FACES } from '../text/faces/default';
import { createTableMeasurer } from '../text/measure';
import { frameMinWidth, isSequence } from './graph';
import { type LayoutDocOptions, layoutDoc } from './layout-doc';

/** How far a frame may move between the two drawings: positions are
 *  written as whole units, so a frame round them can move by under one. */
const UNIT = 1;

/** What went wrong for one document, each as a sentence naming the ids. */
export interface PlacesProblems {
  /** Frames whose box differs between the two drawings. */
  differed: string[];
  /** Frames the fresh layout made narrower than their title needs. */
  narrow: string[];
  /** Frames that reach outside their fresh box once drawn from places, so
   *  they may cover what the fresh layout kept clear. */
  grew: string[];
  /** Frames over a frame neither inside nor round them. */
  strangers: string[];
  /** Frames over a node that is not their member. */
  nonMembers: string[];
}

function overlap(a: Rect, b: Rect): boolean {
  return (
    a.x < b.x + b.w - 0.5 &&
    b.x < a.x + a.w - 0.5 &&
    a.y < b.y + b.h - 0.5 &&
    b.y < a.y + a.h - 0.5
  );
}

/** The frames drawn over what they do not hold, as two lists. */
export function framesOver(
  doc: DiagramDoc,
  g: Geometry
): { strangers: string[]; nonMembers: string[] } {
  const up = new Map<Id, Id | undefined>();
  for (const x of doc.groups ?? []) up.set(x.id, x.group);
  for (const n of doc.nodes) up.set(n.id, n.group);
  const within = (a: Id, b: Id) => {
    for (let p = up.get(a), d = 0; p && d < 1000; p = up.get(p), d++)
      if (p === b) return true;
    return false;
  };
  const strangers: string[] = [];
  const nonMembers: string[] = [];
  for (const f of g.groups) {
    for (const o of g.groups)
      if (
        o.id < f.id &&
        !within(f.id, o.id) &&
        !within(o.id, f.id) &&
        overlap(f, o)
      )
        strangers.push(`${f.id} over ${o.id}`);
    for (const n of g.nodes)
      if (!within(n.id, f.id) && overlap(f, n))
        nonMembers.push(`${f.id} over ${n.id}`);
  }
  return { strangers, nonMembers };
}

/** `doc` with the places of `g` written in, as an auto layout writes them:
 *  every node's whole-unit corner, and no bounds on a group that holds a
 *  node, so its frame is fitted round what it holds. */
export function withPlaces(doc: DiagramDoc, g: Geometry): DiagramDoc {
  const nodes = new Map(g.nodes.map(b => [b.id, b]));
  const holding = new Set<Id>();
  const parent = new Map((doc.groups ?? []).map(x => [x.id, x.group]));
  for (const n of doc.nodes)
    for (let at = n.group, d = 0; at && d < 1000; at = parent.get(at), d++)
      holding.add(at);
  return {
    ...doc,
    nodes: doc.nodes.map(n => {
      const b = nodes.get(n.id);
      return b ? { ...n, x: Math.round(b.x), y: Math.round(b.y) } : n;
    }),
    ...(doc.groups
      ? {
          groups: doc.groups.map(x => {
            if (!holding.has(x.id)) return x;
            const { x: _x, y: _y, w: _w, h: _h, ...rest } = x;
            return rest;
          }),
        }
      : {}),
  };
}

/** Lays `doc` out afresh and again from the places it gives, and says
 *  where the two disagree. Null when the fresh layout was not layered. */
export async function placesProblems(
  doc: DiagramDoc,
  sizes: Sizes,
  options: LayoutDocOptions = {}
): Promise<PlacesProblems | null> {
  const fresh = await layoutDoc(doc, sizes, {
    ...options,
    positions: 'fresh',
  });
  if (!fresh.ok) throw new Error(`not laid out: ${fresh.reason}`);
  if (fresh.method !== 'layered') return null;
  const placed = withPlaces(doc, fresh.geometry);
  const again = await layoutDoc(placed, sizes, options);
  if (!again.ok) throw new Error(`not laid out again: ${again.reason}`);
  const before = new Map(fresh.geometry.groups.map(b => [b.id, b]));
  const narrow: string[] = [];
  for (const t of sizes.groupTitles) {
    const a = before.get(t.id);
    if (a && a.w < frameMinWidth(t) - UNIT)
      narrow.push(`${t.id}: ${a.w} wide for a title of ${t.w}`);
  }
  const differed: string[] = [];
  const grew: string[] = [];
  for (const b of again.geometry.groups) {
    const a = before.get(b.id);
    if (
      a &&
      (b.x < a.x - UNIT ||
        b.y < a.y - UNIT ||
        b.x + b.w > a.x + a.w + UNIT ||
        b.y + b.h > a.y + a.h + UNIT)
    )
      grew.push(
        `${b.id}: ${a.x},${a.y} ${a.w}x${a.h} then ${b.x},${b.y} ${b.w}x${b.h}`
      );
    if (
      !a ||
      Math.abs(a.x - b.x) > UNIT ||
      Math.abs(a.y - b.y) > UNIT ||
      Math.abs(a.w - b.w) > UNIT ||
      Math.abs(a.h - b.h) > UNIT
    )
      differed.push(
        `${b.id}: ${a ? `${a.x},${a.y} ${a.w}x${a.h}` : 'none'} then ${b.x},${b.y} ${b.w}x${b.h}`
      );
  }
  const one = framesOver(doc, fresh.geometry);
  const two = framesOver(placed, again.geometry);
  const unique = (xs: string[]) => [...new Set(xs)];
  return {
    narrow,
    differed,
    grew,
    strangers: unique([...one.strangers, ...two.strangers]),
    nonMembers: unique([...one.nonMembers, ...two.nonMembers]),
  };
}

const CORPUS = here('../../../../corpus');
/** The two stress files that take seconds each to lay out. */
const SLOW = ['services-2000.json', 'deps-5000.json'];
const MEASURER = createTableMeasurer(DEFAULT_FACES);

/** Sizes measured with the default text tables, as a page measures. */
export function measuredSizes(doc: DiagramDoc): Sizes {
  return measure(doc, { shapes: defaultShapeRegistry, measurer: MEASURER })
    .sizes;
}

/** Every corpus document that is not a sequence diagram, JSON and Mermaid,
 *  by its path in the corpus, without the slowest stress files unless
 *  `slow`. Which of them lay out layered is for layout to say. */
export function corpusGraphs(slow = false): [string, DiagramDoc][] {
  const out: [string, DiagramDoc][] = [];
  for (const f of [
    ...listFiles(`${CORPUS}/json`, '.json'),
    ...listFiles(`${CORPUS}/stress`, '.json'),
  ]) {
    if (!slow && SLOW.some(s => f.endsWith(s))) continue;
    out.push([f.slice(CORPUS.length + 1), JSON.parse(readText(f))]);
  }
  for (const f of listFiles(`${CORPUS}/mermaid`, '.mmd')) {
    const r = fromMermaid(readText(f));
    if (r.status === 'ok') out.push([f.slice(CORPUS.length + 1), r.doc]);
  }
  return out.filter(([, d]) => !isSequence(d));
}

/** The document in `direction`. */
export function turned(doc: DiagramDoc, direction: Direction): DiagramDoc {
  return { ...doc, direction };
}

const WORDS = ['api', 'cache', 'queue', 'worker', 'store', 'gate', 'edge'];

/**
 * A nested diagram made from `seed`: up to five groups nested up to four
 * deep, each holding a node at some depth, some with titles far wider than
 * what they hold, some collapsed, some not drawn and some with bounds of
 * their own, round a dozen nodes joined at random.
 */
export function nestedDiagram(seed: number): DiagramDoc {
  const rand = mulberry32(seed);
  const pick = (n: number) => Math.floor(rand() * n);
  const groups: NonNullable<DiagramDoc['groups']> = [];
  const count = 1 + pick(5);
  for (let i = 0; i < count; i++) {
    const parent = i > 0 && rand() < 0.6 ? `g${pick(i)}` : undefined;
    const words = 1 + pick(rand() < 0.4 ? 9 : 2);
    const label =
      rand() < 0.15
        ? undefined
        : Array.from({ length: words }, () => WORDS[pick(WORDS.length)]).join(
            ' '
          );
    groups.push({
      id: `g${i}`,
      ...(label ? { label } : {}),
      ...(parent ? { group: parent } : {}),
      ...(rand() < 0.08 ? { frame: false } : {}),
      ...(rand() < 0.08 ? { collapsed: true } : {}),
      ...(rand() < 0.08 ? { x: 0, y: 0, w: 200, h: 120 } : {}),
    });
  }
  const nodes: DiagramDoc['nodes'] = [];
  const n = 2 + pick(11);
  for (let i = 0; i < n; i++) {
    const group = rand() < 0.65 ? `g${pick(count)}` : undefined;
    nodes.push({
      id: `n${i}`,
      label: WORDS[pick(WORDS.length)],
      ...(rand() < 0.2 ? { w: 40 + pick(160), h: 30 + pick(60) } : {}),
      ...(group ? { group } : {}),
    });
  }
  // Every group holds a node, at some depth, so that the frames come from
  // where nodes were put; groups with nothing in them have tests of their
  // own.
  const held = new Set<string>();
  const parentOf = new Map(groups.map(x => [x.id, x.group]));
  for (const node of nodes)
    for (let at = node.group, d = 0; at && d < 10; at = parentOf.get(at), d++)
      held.add(at);
  for (const x of [...groups].reverse())
    if (!held.has(x.id)) {
      nodes.push({ id: `n${nodes.length}`, label: 'queue', group: x.id });
      for (let at: string | undefined = x.id; at; at = parentOf.get(at))
        held.add(at);
    }
  const edges: DiagramDoc['edges'] = [];
  const m = pick(2 * nodes.length);
  for (let i = 0; i < m; i++) {
    const from = `n${pick(nodes.length)}`;
    const to = rand() < 0.1 ? `g${pick(count)}` : `n${pick(nodes.length)}`;
    if (from !== to) edges.push({ id: `e${i}`, from, to });
  }
  return { version: 1, nodes, edges, groups };
}
