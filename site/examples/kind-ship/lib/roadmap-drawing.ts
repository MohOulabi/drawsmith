import type {
  DiagramDoc,
  DiagramNode,
  EdgePath,
  Id,
  KindLook,
  LayoutResult,
  ShapeDefinition,
  Sizes,
} from '@drawsmith/core';
import { type Place, placed } from '@drawsmith/core/kind-kit';
import type { KindLookContext } from '@drawsmith/core/svg';

/** One week of a stage, in the diagram's units. */
export const WEEK = 60;
/** How tall a stage is. */
export const STAGE_HEIGHT = 52;
/** How far the point of a stage reaches past its body. */
const POINT = 16;
/** The room above the row that the first line runs in. */
const LIFT = 22;
/** The room between the row of stages and the first milestone. */
const BELOW = 24;

/** Where a stage is in its work. */
export type Status = 'planned' | 'doing' | 'done';
export const STATUSES: readonly Status[] = ['planned', 'doing', 'done'];

// [!mark helpers:22] [!note What the roadmap keeps of its own lives in each node's meta, which Drawsmith carries and never reads.]
/** How many weeks a stage takes: its `meta.weeks`, at least one. */
export function weeksOf(node: DiagramNode): number {
  const weeks = node.meta?.weeks;
  return typeof weeks === 'number' && weeks >= 1 ? Math.round(weeks) : 1;
}

/** Where a stage is in its work: its `meta.status`, else planned. */
export function statusOf(node: DiagramNode): Status {
  const status = node.meta?.status;
  return STATUSES.find(s => s === status) ?? 'planned';
}

/** The stage a milestone is due at the end of: its `meta.stage`. */
export function stageOf(node: DiagramNode): Id | undefined {
  const stage = node.meta?.stage;
  return typeof stage === 'string' ? stage : undefined;
}

/** The stages, in the order they run: every node that is no milestone. */
export function stagesOf(nodes: readonly DiagramNode[]): DiagramNode[] {
  return nodes.filter(n => stageOf(n) === undefined);
}

// [!mark shape:15]
/** A stage is drawn as an arrow pointing to the next one. */
export const stageShape: ShapeDefinition = {
  name: 'custom:stage',
  size: { w: 2 * WEEK, h: STAGE_HEIGHT },
  icon: false,
  // [!note Mermaid, draw.io and any page without this definition draw the built-in step shape in its place.]
  standIn: 'step',
  outline: (w, h) =>
    `M0 0H${w - POINT}L${w} ${h / 2}L${w - POINT} ${h}H0L${POINT} ${h / 2}Z`,
  // [!note The words keep clear of the notch and the point.]
  label: (w, h) => ({
    x: POINT + 4,
    y: 0,
    w: Math.max(0, w - 2 * POINT - 8),
    h,
  }),
};

// [!mark look:19]
/** How a node looks where it stands: a stage by its status, and a
 *  milestone as a small solid pill. */
export function roadmapLook(
  node: DiagramNode,
  _ctx: KindLookContext
): KindLook {
  if (stageOf(node) !== undefined)
    return {
      shape: 'stadium',
      fill: 'solid',
      style: { color: 'rose', padding: 6 },
    };
  const status = statusOf(node);
  if (status === 'done')
    return { shape: 'custom:stage', fill: 'solid', style: { color: 'teal' } };
  if (status === 'doing')
    return { shape: 'custom:stage', style: { color: 'amber' } };
  return { shape: 'custom:stage', style: { dash: true } };
}

/** The roadmap's places: the stages in a row, each as long as its weeks,
 *  the milestones under the end of their stage, and the lines that join
 *  two stages over the top of the row. */
export function layOut(doc: DiagramDoc, sizes: Sizes): LayoutResult {
  const size = new Map(sizes.nodes.map(s => [s.id, s]));
  const places: Record<Id, Place> = {};
  // [!mark row:7]
  let x = 0;
  for (const stage of stagesOf(doc.nodes)) {
    if (stage.hidden) continue;
    // [!note Never narrower than its words need, so a short stage keeps its name.]
    const w = Math.max(weeksOf(stage) * WEEK, size.get(stage.id)?.w ?? 0);
    places[stage.id] = { x, y: 0, w, h: STAGE_HEIGHT };
    x += w + 4;
  }
  // [!mark milestones:22]
  // Milestones are placed from left to right, and each row keeps where
  // it reaches, so two never meet.
  const wanted = doc.nodes.flatMap(node => {
    const stage = stageOf(node);
    if (stage === undefined || node.hidden) return [];
    const s = size.get(node.id) ?? { w: 120, h: 32 };
    const end = places[stage];
    // [!note A milestone whose stage is gone still gets a place, after the row. The editor takes it away in the same step.]
    const want = end ? end.x + (end.w ?? 0) - s.w : x;
    return [{ node, s, want }];
  });
  const reach: number[] = [];
  for (const { node, s, want } of wanted.sort((a, b) => a.want - b.want)) {
    let row = 0;
    while ((reach[row] ?? Number.NEGATIVE_INFINITY) > want - 8) row++;
    places[node.id] = {
      x: want,
      y: STAGE_HEIGHT + BELOW + row * (s.h + 8),
      w: s.w,
      h: s.h,
    };
    reach[row] = want + s.w;
  }
  // [!mark lines:20]
  const edges: EdgePath[] = [];
  doc.edges.forEach((edge, i) => {
    const a = places[edge.from];
    const b = places[edge.to];
    // [!note A line with a milestone at either end is left to the router.]
    if (!a || !b || a.y !== 0 || b.y !== 0 || edge.hidden) return;
    const from = a.x + (a.w ?? 0) / 2;
    const to = b.x + (b.w ?? 0) / 2;
    const over = -LIFT - (i % 3) * 12;
    edges.push({
      id: edge.id,
      points: [
        { x: from, y: 0 },
        { x: from, y: over },
        { x: to, y: over },
        { x: to, y: 0 },
      ],
    });
  });
  return { doc: placed(doc, places), edges };
}
