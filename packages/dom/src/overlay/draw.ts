/* @drawsmith/dom/overlay/draw: the overlay drawn into a page with no
   framework. `drawOverlays(editor, layer, looks)` keeps a group of SVG
   elements in step with an editing session, in the library's look or a
   host's, each record's element changed in place from one drawing to the
   next by its key, never drawn again whole. It is an entry of its own so an
   editor drawn by a framework never loads it, and it reaches the looks it
   draws with, `@drawsmith/dom/overlay`, by name. */

import {
  defaultLooks,
  type LookName,
  layOutOverlay,
  type OverlayChanges,
  type OverlayEntry,
  type OverlayItems,
  type OverlayRecord,
  type OverlayTspan,
  sameRecord,
} from '@drawsmith/dom/overlay';
import type { Overlay } from '../session/overlay';

/** A look a host gives `drawOverlays`: what one item is drawn with, in
 *  place of the library's. `item.default` is the library's look of it:
 *  return it to keep it. What any other answer gives is put in a group of
 *  the library's at the item's place (`OverlayPiece.place`) with the
 *  overlay's name and the item's state words, so the press, the area it
 *  is found in, the keys and what is said stay the library's. */
export type HostLook<Item> = (
  item: Item & { default: readonly OverlayRecord[] },
  overlay: Overlay
) => readonly OverlayRecord[];

/** The looks `drawOverlays` draws with, by overlay. One left out is the
 *  library's (`defaultLooks`). An overlay is removed with the session's
 *  own switch, `createEditor`'s `overlays`, which also stops it taking a
 *  press. */
export type OverlayLooks = {
  readonly [K in LookName]?: HostLook<OverlayItems[K]>;
};

/** What `drawOverlays` reads of a session. */
export interface OverlaySource {
  getOverlay(): Overlay;
  subscribe(listener: () => void): () => void;
}

const SVG = 'http://www.w3.org/2000/svg';

/** Keys of a record that are not written as attributes. */
const NOT_WRITTEN: ReadonlySet<string> = new Set([
  'type',
  'key',
  'children',
  'text',
  'fade',
]);

/** A record to draw as an element, or a run of text. */
type Drawn = OverlayRecord | OverlayTspan;

/** The attribute a record's key is written as. */
function attributeName(name: string): string {
  if (name === 'className') return 'class';
  if (name.startsWith('data-')) return name;
  return name.replace(/[A-Z]/g, c => `-${c.toLowerCase()}`);
}

/** The records an entry is drawn with, given what replaced each look. */
function recordsOf(
  entry: OverlayEntry,
  changes: OverlayChanges,
  overlay: Overlay,
  out: Drawn[]
): void {
  if (entry.type === 'set') {
    const children: Drawn[] = [];
    for (const e of entry.entries) recordsOf(e, changes, overlay, children);
    out.push({
      type: 'g',
      key: entry.key,
      className: entry.className,
      children: children as OverlayRecord[],
    });
    return;
  }
  if (entry.type !== 'item') {
    out.push(entry);
    return;
  }
  const look = changes[entry.name]?.render as
    | HostLook<OverlayItems[LookName]>
    | undefined;
  const own = entry.own;
  const given = look?.({ ...entry.item, default: own }, overlay) ?? own;
  if (given === own) {
    // Keyed by the item, so an item's elements follow it.
    own.forEach((r, i) => {
      out.push({ ...r, key: `${entry.key} ${r.key ?? i}` });
    });
    return;
  }
  out.push({
    type: 'g',
    key: entry.key,
    className: undefined,
    'data-drawsmith-overlay': entry.name,
    'data-drawsmith-state': entry.state,
    // A kind's handle keeps its name whatever is drawn for it.
    'data-drawsmith-handle':
      entry.name === 'kindHandles'
        ? (entry.item as { name?: string }).name
        : undefined,
    transform: entry.place,
    children: given,
  });
}

/** What each element drawn was last drawn from, and the key it was drawn
 *  under among its siblings. */
const drawnFrom = new WeakMap<Element, Drawn>();
const keys = new WeakMap<Element, string>();

/** Writes the attributes of `record` on `el`, which was drawn from
 *  `was`. */
function writeAttributes(el: Element, record: Drawn, was: Drawn | undefined) {
  const now = record as unknown as Record<string, unknown>;
  const before = was as unknown as Record<string, unknown> | undefined;
  for (const name in now) {
    if (NOT_WRITTEN.has(name)) continue;
    const value = now[name];
    if (before && before[name] === value) continue;
    if (value === undefined || value === null || value === false)
      el.removeAttribute(attributeName(name));
    else el.setAttribute(attributeName(name), String(value));
  }
  if (before)
    for (const name in before)
      if (
        !NOT_WRITTEN.has(name) &&
        !(name in now) &&
        before[name] !== undefined
      )
        el.removeAttribute(attributeName(name));
}

/** Whether a reader asked for less motion. */
function reducedMotion(el: Element): boolean {
  return (
    el.ownerDocument.defaultView?.matchMedia?.(
      '(prefers-reduced-motion: reduce)'
    ).matches === true
  );
}

/** Makes `parent`'s children the elements of `records`, in order, keeping
 *  each element whose record has the same key and tag and changing only
 *  what changed. */
function draw(parent: Element, records: readonly Drawn[]): void {
  const byKey = new Map<string, Element>();
  for (const child of parent.children) {
    const key = keys.get(child);
    if (key !== undefined) byKey.set(key, child);
  }
  const used = new Set<string>();
  records.forEach((record, i) => {
    let key = record.key ?? `#${i}`;
    if (used.has(key)) key = `${key}#${i}`;
    used.add(key);
    let el = byKey.get(key);
    const was =
      el && el.tagName === record.type ? drawnFrom.get(el) : undefined;
    if (!was) el = undefined;
    if (!el) {
      el = parent.ownerDocument.createElementNS(SVG, record.type);
      keys.set(el, key);
    } else byKey.delete(key);
    if (!was || !sameRecord(record, was)) {
      writeAttributes(el, record, was);
      if (record.type === 'text' || record.type === 'tspan') {
        if ('children' in record && record.children) draw(el, record.children);
        else if (el.textContent !== (record.text ?? ''))
          el.textContent = record.text ?? '';
      } else if (record.type === 'g') draw(el, record.children);
      if (
        !was &&
        record.type === 'circle' &&
        record.fade &&
        record.fade > 0 &&
        typeof el.animate === 'function' &&
        !reducedMotion(parent)
      )
        el.animate([{ opacity: 0 }, { opacity: 0.6 }, { opacity: 0 }], {
          duration: record.fade,
          easing: 'ease-in-out',
          fill: 'forwards',
        });
    }
    drawnFrom.set(el, record);
    const at = parent.children[i];
    if (at !== el) parent.insertBefore(el, at ?? null);
  });
  for (const el of byKey.values()) el.remove();
}

/**
 * Draws `editor`'s overlay into `layer`, an SVG group in the same
 * transformed group as the diagram, and keeps it in step: each time the
 * session hands out a new overlay, only the elements whose records
 * changed are written. `looks` replaces the look of some overlays (see
 * `HostLook`); the rest are the library's, which is the same markup
 * `<Canvas>` draws. Returns a function that stops and takes the drawing
 * away.
 */
export function drawOverlays(
  editor: OverlaySource,
  layer: Element,
  looks: OverlayLooks = {}
): () => void {
  const changes: { [K in LookName]?: { render: unknown } } = {};
  for (const name of Object.keys(looks) as LookName[]) {
    const look = looks[name];
    if (look && look !== defaultLooks[name]) changes[name] = { render: look };
  }
  const root = layer.ownerDocument.createElementNS(SVG, 'g');
  root.setAttribute('class', 'drawsmith-overlay');
  root.setAttribute('pointer-events', 'none');
  root.setAttribute('aria-hidden', 'true');
  layer.append(root);
  let shown: Overlay | null = null;
  function paint(): void {
    const overlay = editor.getOverlay();
    if (overlay === shown) return;
    shown = overlay;
    const records: Drawn[] = [];
    for (const entry of layOutOverlay(overlay, { changes }))
      recordsOf(entry, changes, overlay, records);
    draw(root, records);
  }
  const off = editor.subscribe(paint);
  paint();
  return () => {
    off();
    root.remove();
  };
}
