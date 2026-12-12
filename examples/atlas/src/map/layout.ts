/*
 * The map's own layout for what is inside a frame: columns by call depth,
 * left to right. Each team or zone is a region whose rule is this layout
 * (`custom:columns`), so the library lays out each frame alone and then
 * places the frames as boxes with the ordinary layered layout, routing the
 * lines between them. A frame comes out a compact block, and the map as a
 * whole stays near the shape of a screen.
 *
 * Within a frame a service stands one column right of the furthest caller
 * inside the same frame, and each column is ordered by where its callers
 * stand, so lines mostly run forward and cross little. Lines inside the
 * frame are left to the library's router.
 */

import type { DiagramDoc, LayoutEngine } from '@drawsmith/core';

export const ATLAS = 'custom:atlas';

/** Space between columns and between rows, in canvas units. */
const GAP_X = 48;
const GAP_Y = 18;
/** Columns taller than this many cards wrap into a second column. */
const MOST_ROWS = 5;

/** Each node's column: one past its furthest caller inside the frame,
 *  with cycles broken by document order. */
export function columnsOf(doc: DiagramDoc): Map<string, number> {
  const ids = doc.nodes.map(n => n.id);
  const inside = new Set(ids);
  const callers = new Map<string, string[]>(ids.map(id => [id, []]));
  for (const e of doc.edges)
    if (inside.has(e.from) && inside.has(e.to) && e.from !== e.to)
      callers.get(e.to)?.push(e.from);
  const column = new Map<string, number>();
  const visiting = new Set<string>();
  const depth = (id: string): number => {
    const known = column.get(id);
    if (known !== undefined) return known;
    if (visiting.has(id)) return 0;
    visiting.add(id);
    let d = 0;
    for (const from of callers.get(id) ?? []) d = Math.max(d, depth(from) + 1);
    visiting.delete(id);
    column.set(id, d);
    return d;
  };
  for (const id of ids) depth(id);
  return column;
}

/** Places one frame's nodes from 0,0: each node's place and the size of
 *  the block they make. */
function placeBlock(
  doc: DiagramDoc,
  ids: readonly string[]
): { place: Map<string, { x: number; y: number }>; w: number; h: number } {
  const keep = new Set(ids);
  doc = {
    ...doc,
    nodes: doc.nodes.filter(n => keep.has(n.id)),
    edges: doc.edges.filter(e => keep.has(e.from) && keep.has(e.to)),
  };
  const column = columnsOf(doc);
  const order = new Map(doc.nodes.map((n, i) => [n.id, i]));
  const byColumn: string[][] = [];
  for (const node of doc.nodes) {
    const c = column.get(node.id) ?? 0;
    if (!byColumn[c]) byColumn[c] = [];
    byColumn[c].push(node.id);
  }
  // Wrap a tall column into two, so a frame keeps a sensible shape.
  const columns = byColumn
    .filter(Boolean)
    .flatMap(ids =>
      ids.length > MOST_ROWS
        ? [
            ids.slice(0, Math.ceil(ids.length / 2)),
            ids.slice(Math.ceil(ids.length / 2)),
          ]
        : [ids]
    );
  // Order each column by the mean row of its callers in earlier columns.
  const row = new Map<string, number>();
  const callersOf = new Map<string, string[]>();
  for (const e of doc.edges) {
    if (!callersOf.has(e.to)) callersOf.set(e.to, []);
    callersOf.get(e.to)?.push(e.from);
  }
  for (const ids of columns) {
    const weight = (id: string) => {
      const rows = (callersOf.get(id) ?? [])
        .map(from => row.get(from))
        .filter((r): r is number => r !== undefined);
      return rows.length
        ? rows.reduce((a, b) => a + b, 0) / rows.length
        : (order.get(id) ?? 0) / 100;
    };
    ids.sort(
      (a, b) =>
        weight(a) - weight(b) || (order.get(a) ?? 0) - (order.get(b) ?? 0)
    );
    for (const [i, id] of ids.entries()) row.set(id, i);
  }
  const size = new Map(
    doc.nodes.map(n => [n.id, { w: n.w ?? 200, h: n.h ?? 56 }])
  );
  const tallest = Math.max(
    ...columns.map(
      ids =>
        ids.reduce((sum, id) => sum + (size.get(id)?.h ?? 0), 0) +
        GAP_Y * (ids.length - 1)
    )
  );
  const place = new Map<string, { x: number; y: number }>();
  let x = 0;
  for (const ids of columns) {
    const height =
      ids.reduce((sum, id) => sum + (size.get(id)?.h ?? 0), 0) +
      GAP_Y * (ids.length - 1);
    let y = (tallest - height) / 2;
    let widest = 0;
    for (const id of ids) {
      const s = size.get(id) ?? { w: 200, h: 56 };
      place.set(id, { x, y: Math.round(y) });
      y += s.h + GAP_Y;
      widest = Math.max(widest, s.w);
    }
    x += widest + GAP_X;
  }
  return { place, w: Math.max(0, x - GAP_X), h: tallest };
}

/** Room round a block for its frame: the frame's padding and its title. */
const FRAME_ROOM = { x: 40, top: 56, bottom: 40 };

/**
 * The whole map: each frame's block laid out alone, then the blocks set
 * in rows in the order the document lists its frames, as many to a row
 * as keeps the map nearest the shape of a wide screen.
 */
export function arrange(doc: DiagramDoc): DiagramDoc {
  const groups = (doc.groups ?? []).filter(g =>
    doc.nodes.some(n => n.group === g.id)
  );
  const blocks = groups.map(g => ({
    id: g.id,
    ...placeBlock(
      doc,
      doc.nodes.filter(n => n.group === g.id).map(n => n.id)
    ),
  }));
  const loose = doc.nodes.filter(n => !groups.some(g => g.id === n.group));
  if (loose.length)
    blocks.push({
      id: '',
      ...placeBlock(
        doc,
        loose.map(n => n.id)
      ),
    });
  // Try each row width a run of blocks can make, and keep the one whose
  // map is nearest the aimed shape.
  let best = { width: Infinity, score: Infinity };
  for (let i = 0; i < blocks.length; i++) {
    let width = -BLOCK_GAP;
    for (const block of blocks.slice(i)) {
      width += outer(block) + BLOCK_GAP;
      const { w, h } = packed(blocks, width);
      const score = Math.abs(Math.log(w / Math.max(h, 1) / ASPECT));
      if (score < best.score - 1e-9) best = { width, score };
    }
  }
  const places = packed(blocks, best.width).places;
  return {
    ...doc,
    nodes: doc.nodes.map(n => {
      const at = places.get(n.id);
      return at ? { ...n, x: Math.round(at.x), y: Math.round(at.y) } : n;
    }),
  };
}

/** The shape the map aims for, width over height: a laptop's map area. */
const ASPECT = 1.4;
const BLOCK_GAP = 72;

interface Block {
  place: Map<string, { x: number; y: number }>;
  w: number;
  h: number;
}

/** A block's width with its frame's room. */
function outer(block: Block): number {
  return block.w + FRAME_ROOM.x * 2;
}

/** Blocks in rows no wider than `most`, in order, each row's blocks
 *  centred on the row's middle line. */
function packed(blocks: readonly Block[], most: number) {
  const rows: Block[][] = [];
  let used = 0;
  for (const block of blocks) {
    const last = rows.at(-1);
    if (last && used + BLOCK_GAP + outer(block) <= most + 0.5) {
      last.push(block);
      used += BLOCK_GAP + outer(block);
    } else {
      rows.push([block]);
      used = outer(block);
    }
  }
  const places = new Map<string, { x: number; y: number }>();
  let y = 0;
  let width = 0;
  for (const row of rows) {
    const tallest = Math.max(...row.map(b => b.h));
    let x = 0;
    for (const block of row) {
      const top = y + FRAME_ROOM.top + (tallest - block.h) / 2;
      const left = x + FRAME_ROOM.x;
      for (const [id, at] of block.place)
        places.set(id, { x: left + at.x, y: top + at.y });
      x += block.w + FRAME_ROOM.x * 2 + BLOCK_GAP;
    }
    width = Math.max(width, x - BLOCK_GAP);
    y += tallest + FRAME_ROOM.top + FRAME_ROOM.bottom + BLOCK_GAP;
  }
  return { places, w: width, h: y - BLOCK_GAP };
}

export const ATLAS_LAYOUT: LayoutEngine = {
  name: ATLAS,
  editing: { byPosition: false },
  run: async doc => ({ doc: arrange(doc) }),
};
