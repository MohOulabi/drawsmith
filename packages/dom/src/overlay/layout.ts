// The overlay a session hands out, laid out as what to draw: every item
// with the look the library gives it, where a host's look of it goes, and
// its state words, in paint order inside the groups a page's CSS reaches.
// A binding draws the records and puts a host's look in a group of its
// own at the item's place; nothing here knows the DOM or a framework.

import type { Rect } from '@drawsmith/core';
import type {
  HandleTarget,
  Outline,
  Overlay,
  PointedHandle,
} from '../session/overlay';
import type { LookName, OverlayItems } from './items';
import {
  defaultLooks,
  ghostTransform,
  guidePath,
  guideRecord,
  handleZoom,
  manyOutlines,
  NO_BOX,
  resizeBox,
  sizeOffset,
  stateWords,
} from './looks';
import type { OverlayRecord } from './records';

/** One item of an overlay, laid out. */
export interface OverlayPiece<K extends LookName = LookName> {
  type: 'item';
  /** The overlay it is of. */
  name: K;
  /** Tells it from the other items beside it. */
  key: string;
  /** What a look is given. */
  item: OverlayItems[K];
  /** Its state in words, which a group round a host's look carries. */
  state: string | undefined;
  /** Where a host's look of it is put, as SVG's `transform`: about a
   *  handle's, a point's or a hint's middle in screen pixels, from a box's
   *  own corner turned with it; undefined for a line, drawn in canvas
   *  units. */
  place: string | undefined;
  /** The library's look of it, with a host's class added. */
  own: readonly OverlayRecord[];
}

/** A group the library draws round some items, which a page's CSS
 *  reaches by its class (`drawsmith-handles`, `drawsmith-connect`). */
export interface OverlaySet {
  type: 'set';
  key: string;
  className: string;
  entries: readonly OverlayEntry[];
}

/** What the overlay is drawn from: an item a host's look may replace, a
 *  group round some, or a record that is always the library's (the box
 *  round several selected, the one outline of more than a hundred
 *  selected, the guides when no host's look is given for them). */
export type OverlayEntry = OverlayPiece | OverlaySet | OverlayRecord;

/** What a host said of one overlay: a class for everything it draws, and
 *  whether a look of its own replaces the library's. */
export interface OverlayChange {
  readonly className?: string | undefined;
  /** Set when a host's look draws the items: anything but undefined. */
  readonly render?: unknown;
}

/** What a host said of the overlays it named. */
export type OverlayChanges = {
  readonly [K in LookName]?: OverlayChange | undefined;
} & {
  /** Overlays the host removed. A removed overlay is not handed out by
   *  the session either; the resize handles' group is left out too. */
  readonly off?: ReadonlySet<string> | undefined;
};

/** What `layOutOverlay` is told besides the overlay. */
export interface OverlayLayoutOptions {
  /** What a host said of each overlay. */
  changes?: OverlayChanges | undefined;
  /** The part of a large diagram drawn: outlines of the selection outside
   *  it are left out, as the items they go round are. */
  area?: Rect | null | undefined;
}

/** More selected outlines than this are drawn as one path for boxes and
 *  one for edges. */
const MERGE_ABOVE = 100;

/** The types of guide drawn, each as one path, in the order they are
 *  painted. */
const GUIDE_TYPES = ['align', 'gap', 'size'] as const;
type GuideType = (typeof GUIDE_TYPES)[number];

/** Whether a box from (x0, y0) to (x1, y1) meets `area`. */
function meets(area: Rect, x0: number, y0: number, x1: number, y1: number) {
  return (
    x1 >= area.x &&
    x0 <= area.x + area.w &&
    y1 >= area.y &&
    y0 <= area.y + area.h
  );
}

/** Whether an outline lies at least partly inside `area`. */
function seen(o: Outline, area: Rect): boolean {
  if (o.type !== 'edge')
    return meets(area, o.box.x, o.box.y, o.box.x + o.box.w, o.box.y + o.box.h);
  let x0 = Number.POSITIVE_INFINITY;
  let y0 = Number.POSITIVE_INFINITY;
  let x1 = Number.NEGATIVE_INFINITY;
  let y1 = Number.NEGATIVE_INFINITY;
  for (const p of o.points) {
    x0 = Math.min(x0, p.x);
    y0 = Math.min(y0, p.y);
    x1 = Math.max(x1, p.x);
    y1 = Math.max(y1, p.y);
  }
  return meets(area, x0, y0, x1, y1);
}

/** Where a host's look of a handle, a point or a hint is put: about the
 *  item's middle, turned with it, in screen pixels at every zoom. */
function about(x: number, y: number, zoom: number, angle?: number): string {
  return `translate(${x} ${y})${angle ? ` rotate(${angle})` : ''} scale(${1 / zoom})`;
}

/** Where a host's look of a box is put: from the box's own corner, in
 *  canvas units, turned about its middle. */
function from(box: Rect, angle?: number): string {
  const at = `translate(${box.x} ${box.y})`;
  return angle ? `${at} rotate(${angle} ${box.w / 2} ${box.h / 2})` : at;
}

/** Whether the pointer rests on, or a press holds, the handle `is`
 *  picks. */
function held(
  pointed: PointedHandle | null | undefined,
  is: (t: HandleTarget) => boolean
): { hovered: boolean; pressed: boolean } {
  const on = pointed ? is(pointed.target) : false;
  return {
    hovered: on && pointed?.pressed === false,
    pressed: on && pointed?.pressed === true,
  };
}

/** `records` with `className` added to each that names an overlay. */
function withClass(
  records: readonly OverlayRecord[],
  className: string | undefined
): readonly OverlayRecord[] {
  if (!className) return records;
  return records.map(r =>
    r['data-drawsmith-overlay'] === undefined
      ? r
      : {
          ...r,
          className: r.className ? `${r.className} ${className}` : className,
        }
  );
}

/**
 * Lays out `overlay` as what to draw, in paint order: each item with the
 * library's look (`defaultLooks`), its state words and the place a host's
 * look of it is put. Every binding draws from this, so they draw the
 * same markup: records as elements, and for an overlay a host replaced,
 * what its look gives in a group at the item's place carrying the
 * overlay's name, the state words and the host's class.
 */
export function layOutOverlay(
  overlay: Overlay,
  options: OverlayLayoutOptions = {}
): OverlayEntry[] {
  const { changes, area } = options;
  const { zoom, pointed, touch } = overlay;
  const hz = handleZoom(overlay);

  function piece<K extends LookName>(
    name: K,
    key: string,
    item: OverlayItems[K],
    state?: string,
    place?: string
  ): OverlayPiece<K> {
    const look = defaultLooks[name] as (
      item: OverlayItems[K],
      overlay: Overlay
    ) => readonly OverlayRecord[];
    return {
      type: 'item',
      name,
      key,
      item,
      state,
      place,
      own: withClass(look(item, overlay), changes?.[name]?.className),
    };
  }

  const out: OverlayEntry[] = [];
  const outline = (
    o: Outline,
    state: 'selected' | 'hovered' | 'entered' | 'focused',
    key: string
  ) =>
    piece(
      'selection',
      key,
      {
        ...o,
        selected: state === 'selected',
        hovered: state === 'hovered',
        entered: state === 'entered',
        focused: state === 'focused',
        zoom,
      },
      state,
      o.type === 'edge' ? undefined : from(o.box, o.angle)
    );

  if (overlay.entered) out.push(outline(overlay.entered, 'entered', 'entered'));

  if (overlay.regions.length > 0)
    out.push({
      type: 'set',
      key: 'regions',
      className: 'drawsmith-regions',
      entries: overlay.regions.map(m => {
        const c = m.chip;
        const hovered = m.hovered === true;
        const far = m.words === null;
        return piece(
          'regions',
          m.id,
          {
            ...m,
            chip: { ...c, x: c.x - m.box.x, y: c.y - m.box.y },
            hovered,
            far,
            zoom,
          },
          stateWords(
            m.selected && 'selected',
            hovered && 'hovered',
            far && 'far'
          ),
          from(m.box)
        );
      }),
    });

  if (overlay.hover) out.push(outline(overlay.hover, 'hovered', 'hover'));

  if (overlay.drop) {
    const d = overlay.drop;
    out.push(
      piece(
        'dropMarks',
        'drop',
        d.type === 'edge'
          ? { type: 'drop', id: d.id, box: NO_BOX, zoom }
          : { type: 'drop', id: d.id, box: d.box, zoom },
        undefined,
        d.type === 'edge' ? undefined : from(d.box)
      )
    );
  }

  const selection = area
    ? overlay.selection.filter(o => seen(o, area))
    : overlay.selection;
  if (selection.length > MERGE_ABOVE)
    out.push(
      ...withClass(manyOutlines(selection, zoom), changes?.selection?.className)
    );
  else
    for (const o of selection)
      out.push(outline(o, 'selected', `${o.type}:${o.id}`));

  if (overlay.row) {
    const r = overlay.row;
    const { box, node } = r;
    // From the row's own corner, turned with its node about the node's
    // middle.
    const place = r.angle
      ? `translate(${box.x} ${box.y}) rotate(${r.angle} ${node.x + node.w / 2 - box.x} ${node.y + node.h / 2 - box.y})`
      : `translate(${box.x} ${box.y})`;
    out.push(
      piece(
        'selectedRow',
        `row:${r.id}`,
        { ...r, zoom },
        stateWords(r.cell !== undefined && 'cell'),
        place
      )
    );
  }

  if (overlay.focus) out.push(outline(overlay.focus, 'focused', 'focus'));

  if (overlay.marquee)
    out.push(
      piece(
        'marquee',
        'marquee',
        { box: overlay.marquee, zoom },
        undefined,
        from(overlay.marquee)
      )
    );

  if (overlay.guides.length > 0) {
    const t = 4 / zoom;
    const offset = sizeOffset(overlay) / zoom;
    const entries: OverlayEntry[] = [];
    if (changes?.guides?.render !== undefined)
      overlay.guides.forEach((guide, i) => {
        if (guidePath(guide, t, offset))
          entries.push(piece('guides', String(i), { ...guide, zoom }));
      });
    else {
      const d: Record<GuideType, string> = { align: '', gap: '', size: '' };
      for (const guide of overlay.guides)
        if (guide.type in d) d[guide.type] += guidePath(guide, t, offset);
      for (const type of GUIDE_TYPES)
        if (d[type])
          entries.push(
            ...withClass(
              [guideRecord(type, d[type], type)],
              changes?.guides?.className
            )
          );
    }
    out.push({
      type: 'set',
      key: 'guides',
      className: 'drawsmith-guides',
      entries,
    });
  }

  const connect = overlay.connect;
  if (connect) {
    // Everything of connecting is drawn at the zoom handles are.
    const entries: OverlayEntry[] = [];
    const line = connect.preview;
    const no = connect.refused;
    if (connect.target)
      entries.push(
        piece(
          'connectPreview',
          'target',
          { type: 'target', box: connect.target, zoom: hz },
          undefined,
          from(connect.target)
        )
      );
    if (no)
      entries.push(
        piece(
          'connectPreview',
          'refused',
          { type: 'refused', ...no, zoom: hz },
          'refused',
          from(no.box)
        )
      );
    if (connect.side)
      entries.push(
        piece('connectPreview', 'side', {
          type: 'side',
          from: connect.side.a,
          to: connect.side.b,
          zoom: hz,
        })
      );
    if (line) {
      const head = connect.head && !no && line.length >= 2;
      const state = stateWords(no !== null && 'refused');
      entries.push(
        piece(
          'connectPreview',
          'line',
          { type: 'line', points: line, head, refused: !!no, zoom: hz },
          state
        )
      );
    }
    // Every other line the drop moves, as it will be drawn.
    for (const m of connect.moved ?? [])
      entries.push(
        piece('connectPreview', `moved ${m.map(p => `${p.x} ${p.y}`).join()}`, {
          type: 'moved',
          points: m,
          zoom: hz,
        })
      );
    const merge = connect.merge;
    if (merge) {
      const state = merge.merges ? 'merges' : 'apart';
      entries.push(
        piece(
          'connectPreview',
          'merge',
          { type: 'merge', ...merge, zoom: hz },
          state,
          about(merge.x, merge.y, hz)
        )
      );
    }
    for (const p of connect.ports) {
      const pressed = held(
        pointed,
        t => t.kind === 'port' && t.id === p.id && t.port === p.port
      ).pressed;
      entries.push(
        piece(
          'connectPoints',
          `${p.id}\n${p.port}`,
          { ...p, pressed, touch, zoom: hz },
          stateWords(
            p.hovered && 'hovered',
            p.active && 'active',
            pressed && 'pressed',
            touch && 'touch'
          ),
          about(p.x, p.y, hz)
        )
      );
    }
    if (connect.slide)
      entries.push(
        piece('connectPreview', 'slide', {
          type: 'slide',
          ...connect.slide,
          zoom: hz,
        })
      );
    for (const m of connect.ends) {
      const s = held(pointed, t => t.kind === 'end' && t.end === m.end);
      entries.push(
        piece(
          'lineHandles',
          `end ${m.end}`,
          { type: 'end', ...m, ...s, touch, zoom: hz },
          stateWords(
            s.hovered && 'hovered',
            s.pressed && 'pressed',
            touch && 'touch'
          ),
          about(m.x, m.y, hz)
        )
      );
    }
    out.push({
      type: 'set',
      key: 'connect',
      className: 'drawsmith-connect',
      entries,
    });
  }

  if (overlay.resizeBox)
    out.push(
      ...withClass(
        [{ ...resizeBox(overlay.resizeBox, overlay), key: 'resize-box' }],
        changes?.resizeHandles?.className
      )
    );

  if (!changes?.off?.has('resizeHandles'))
    out.push({
      type: 'set',
      key: 'handles',
      className: 'drawsmith-handles',
      entries: overlay.handles.map(m => {
        const s = held(pointed, t =>
          t.kind === 'kindHandle'
            ? t.name === m.handle
            : t.kind === 'handle' && t.handle === m.handle
        );
        return piece(
          'resizeHandles',
          m.handle,
          { ...m, ...s, touch, zoom },
          stateWords(
            s.hovered && 'hovered',
            s.pressed && 'pressed',
            touch && 'touch'
          ),
          about(m.x, m.y, hz, m.angle)
        );
      }),
    });

  if (overlay.rotate) {
    const m = overlay.rotate;
    const s = held(pointed, t => t.kind === 'rotate');
    out.push(
      piece(
        'rotateHandle',
        'rotate',
        { ...m, ...s, touch, zoom },
        stateWords(
          s.hovered && 'hovered',
          s.pressed && 'pressed',
          touch && 'touch'
        ),
        about(m.x, m.y, hz, m.angle)
      )
    );
  }

  if (overlay.kindHandles.length > 0)
    out.push({
      type: 'set',
      key: 'kind-handles',
      className: 'drawsmith-kind-handles',
      entries: overlay.kindHandles.map(m => {
        const s = held(
          pointed,
          t => t.kind === 'kindHandle' && t.id === m.id && t.name === m.name
        );
        return piece(
          'kindHandles',
          `${m.name} ${m.id}`,
          { ...m, ...s, touch, zoom },
          stateWords(
            m.type,
            m.focused && 'focused',
            s.hovered && 'hovered',
            s.pressed && 'pressed',
            touch && 'touch'
          ),
          about(m.x, m.y, hz)
        );
      }),
    });

  if (overlay.ghost) {
    const item = { ...overlay.ghost, zoom };
    out.push(piece('ghost', 'ghost', item, undefined, ghostTransform(item)));
  }

  if (overlay.insert)
    out.push(
      piece('dropMarks', 'insert', { type: 'insert', ...overlay.insert, zoom })
    );
  if (overlay.stop)
    out.push(
      piece('dropMarks', 'stop', { type: 'stop', ...overlay.stop, zoom })
    );

  if (overlay.bends.length > 0)
    out.push({
      type: 'set',
      key: 'bends',
      className: 'drawsmith-bends',
      entries: overlay.bends.map(m => {
        const s = held(
          pointed,
          t => t.kind === 'bend' && t.index === m.index && t.middle === m.middle
        );
        return piece(
          'lineHandles',
          `${m.middle ? 'm' : 'b'}${m.index}`,
          {
            type: m.middle ? 'middle' : 'bend',
            index: m.index,
            x: m.x,
            y: m.y,
            set: m.set,
            ...s,
            touch,
            zoom: hz,
          },
          stateWords(
            m.set && 'set',
            s.hovered && 'hovered',
            s.pressed && 'pressed',
            touch && 'touch'
          ),
          about(m.x, m.y, hz)
        );
      }),
    });

  if (overlay.labelPlace) {
    const m = overlay.labelPlace;
    const x = m.box.x + m.box.w;
    out.push(
      piece(
        'lineHandles',
        'label',
        { type: 'label', x, y: m.box.y, ...m, zoom },
        undefined,
        about(x, m.box.y, hz)
      )
    );
  }

  if (overlay.hint)
    out.push(
      piece(
        'hint',
        'hint',
        { ...overlay.hint, zoom },
        undefined,
        about(overlay.hint.x, overlay.hint.y, zoom)
      )
    );

  if (overlay.hold)
    out.push(
      piece(
        'holdRing',
        `hold ${overlay.hold.x} ${overlay.hold.y}`,
        { ...overlay.hold, duration: overlay.feel.motion.hold, zoom },
        undefined,
        about(overlay.hold.x, overlay.hold.y, zoom)
      )
    );

  return out;
}
