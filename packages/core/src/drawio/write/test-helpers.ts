/**
 * For tests only: what a document written as a draw.io file and read back
 * should give, by the tables, and the differences from what it gave.
 */
import type { DiagramFile } from '../../file/types';
import type { Geometry } from '../../geometry/types';
import { regionOf } from '../../model/region';
import type {
  ArrowHead,
  DiagramDoc,
  DiagramEdge,
  DiagramNode,
  NodeStyle,
} from '../../model/types';
import { prepareRender } from '../../render';
import { validateDoc } from '../../schema';
import { DEFAULT_THEME } from '../../theme';
import { fromDrawio, fromDrawioFile } from '..';
import { DRAWIO_SHADOW } from '../read';
import { DRAWIO_HEADS, writeHead, writeShape } from '../tables';
import { type ToDrawioOptions, toDrawio } from './to-drawio';

/** The text the reader gives back for a label: as written when it holds
 *  nothing HTML changes, else with runs of spaces as one and each line
 *  trimmed, as draw.io shows it. */
/** A label's ground as draw.io gives it back: six hex digits, a palette
 *  colour as the theme's light one, any opacity left out. */
function groundBack(c: string | undefined): string | undefined {
  if (c === undefined) return undefined;
  let v = c.startsWith('#')
    ? c.toLowerCase()
    : DEFAULT_THEME.light.palette[
        c as keyof typeof DEFAULT_THEME.light.palette
      ];
  if (/^#[0-9a-f]{3,4}$/.test(v))
    v = `#${[...v.slice(1, 4)].map(ch => ch + ch).join('')}`;
  return v.slice(0, 7);
}

function labelBack(text: string | undefined, stereotype?: string): string {
  const t =
    stereotype === undefined
      ? (text ?? '')
      : `«${stereotype}»${text ? `\n${text}` : ''}`;
  if (!/[\n&<>]/.test(t)) return t;
  const lines = t.split('\n').map(l =>
    l
      .replace(/[\t\n\r ]+/g, ' ')
      .replace(/ {2,}/g, ' ')
      .trim()
  );
  while (lines.length > 1 && lines[lines.length - 1] === '') lines.pop();
  while (lines.length > 1 && lines[0] === '') lines.shift();
  return lines.join('\n');
}

/** The shape a node reads back as. */
function shapeBack(n: DiagramNode): string {
  if (n.compartments?.some(c => c.length > 0))
    return n.shape === 'round' ? 'round' : 'rect';
  let shape = n.shape ?? 'rect';
  if (shape.startsWith('custom:')) shape = 'rect';
  if (shape === 'rect' && (n.style?.radius ?? 0) > 0) shape = 'round';
  if (shape === 'icon')
    return n.icon === undefined || n.icon === 'actor' ? 'icon' : 'rect';
  const to = writeShape(shape as never).row.to;
  return to === 'text' || to === 'frame' || to === 'image' ? 'rect' : to;
}

function headBack(head: ArrowHead): ArrowHead {
  const w = writeHead(head);
  const row = DRAWIO_HEADS.find(r => r.drawio === w?.drawio);
  return (w?.filled ? row?.filled : row?.hollow) ?? head;
}

function routingBack(doc: DiagramDoc, e: DiagramEdge): string {
  if (e.routing) return e.routing;
  const region = regionOf(doc, e.id);
  const radial = region
    ? region.layout?.name === 'radial'
    : doc.layout === 'radial' || (!doc.layout && doc.kind === 'mindmap');
  return radial ? 'curved' : 'orthogonal';
}

/** An opacity as draw.io writes it, in whole hundredths, below 1. */
function opacityBack(opacity: number | undefined): number | undefined {
  if (opacity === undefined) return undefined;
  const back = Math.round(opacity * 100) / 100;
  return back < 1 ? back : undefined;
}

/** A node's padding as it reads back: one number as written, sides each
 *  stated, the theme's inset for one left out. */
function paddingBack(n: DiagramNode): NodeStyle['padding'] {
  const p = n.style?.padding;
  // A class or entity box places its own rows, so it writes none.
  if (n.compartments?.some(c => c.length > 0)) return undefined;
  if (p === undefined || typeof p === 'number') return p;
  const inset = DEFAULT_THEME.node.padding;
  return {
    t: p.t ?? inset,
    r: p.r ?? inset,
    b: p.b ?? inset,
    l: p.l ?? inset,
  };
}

/** The differences between what the tables can say of `doc` and what came
 *  back, one line each. */
export function differences(
  doc: DiagramDoc,
  geometry: Geometry,
  got: DiagramDoc
): string[] {
  const out: string[] = [];
  const same = (path: string, want: unknown, have: unknown): void => {
    if (JSON.stringify(want) !== JSON.stringify(have))
      out.push(`${path}: ${JSON.stringify(want)} -> ${JSON.stringify(have)}`);
  };
  const groups = new Map((doc.groups ?? []).map(g => [g.id, g]));
  const lockedBy = (id: string | undefined): boolean => {
    for (let at = id, i = 0; at !== undefined && i < 64; i++) {
      const g = groups.get(at);
      if (!g) return false;
      if (g.locked) return true;
      at = g.group;
    }
    return false;
  };
  const boxes = new Map(geometry.nodes.map(b => [b.id, b]));
  const nodes = new Map(got.nodes.map(n => [n.id, n]));
  for (const n of doc.nodes) {
    const m = nodes.get(n.id);
    if (!m) {
      out.push(`node ${n.id}: missing`);
      continue;
    }
    same(`node ${n.id}.label`, labelBack(n.label, n.stereotype), m.label ?? '');
    same(`node ${n.id}.shape`, shapeBack(n), m.shape ?? 'rect');
    same(`node ${n.id}.group`, n.group, m.group);
    same(`node ${n.id}.hidden`, n.hidden === true, m.hidden === true);
    same(
      `node ${n.id}.locked`,
      n.locked === true || lockedBy(n.group),
      m.locked === true
    );
    same(`node ${n.id}.link`, n.link, m.link);
    same(
      `node ${n.id}.shadow`,
      n.style?.shadow === undefined ? undefined : DRAWIO_SHADOW,
      m.style?.shadow
    );
    same(
      `node ${n.id}.opacity`,
      opacityBack(n.style?.opacity),
      m.style?.opacity
    );
    same(`node ${n.id}.padding`, paddingBack(n), m.style?.padding);
    const rows = n.compartments?.some(c => c.length > 0)
      ? n.compartments.map(c =>
          c.map(r =>
            labelBack(r)
              .replace(/[ \r]*\n[ \r]*/g, ' ')
              .replace(/^[ \r\n]+|[ \r\n]+$/g, '')
          )
        )
      : undefined;
    same(`node ${n.id}.compartments`, rows, m.compartments);
    const box = boxes.get(n.id);
    if (box && shapeBack(n) !== 'icon' && n.shape !== 'lifeline') {
      same(`node ${n.id}.angle`, box.angle, m.angle);
      for (const k of ['x', 'y', 'w', 'h'] as const)
        if (Math.abs((m[k] ?? 0) - box[k]) > 0.01)
          out.push(`node ${n.id}.${k}: ${box[k]} -> ${m[k]}`);
    }
  }
  const edges = new Map(got.edges.map(e => [e.id, e]));
  // An empty group that is not drawn reads back as nothing, as the writer
  // says, and the lines that end at it with it.
  const empty = new Set(
    (doc.groups ?? [])
      .filter(
        g =>
          (g.frame === false || g.hidden) &&
          ![...doc.nodes, ...(doc.groups ?? [])].some(m => m.group === g.id)
      )
      .map(g => g.id)
  );
  for (const e of doc.edges) {
    const f = edges.get(e.id);
    if (!f && (empty.has(e.from) || empty.has(e.to))) continue;
    if (!f) {
      out.push(`edge ${e.id}: missing`);
      continue;
    }
    same(`edge ${e.id}.ends`, [e.from, e.to], [f.from, f.to]);
    for (const k of ['label', 'fromLabel', 'toLabel'] as const)
      same(
        `edge ${e.id}.${k}`,
        e[k] ? labelBack(e[k]) : undefined,
        f[k] || undefined
      );
    const message = e.variant === 'message';
    const to =
      e.toHead ??
      (message && (e.messageType ?? 'sync') !== 'sync' ? 'open' : 'solid');
    same(`edge ${e.id}.toHead`, headBack(to), f.toHead ?? 'solid');
    same(
      `edge ${e.id}.fromHead`,
      headBack(e.fromHead ?? 'none'),
      f.fromHead ?? 'none'
    );
    same(
      `edge ${e.id}.dash`,
      (e.dash ?? (message && e.messageType === 'return')) === true,
      f.dash === true
    );
    same(
      `edge ${e.id}.dashStyle`,
      (e.dash ?? (message && e.messageType === 'return')) === true &&
        e.dashStyle === 'dotted',
      f.dashStyle === 'dotted'
    );
    same(`edge ${e.id}.routing`, routingBack(doc, e), f.routing);
    same(`edge ${e.id}.hidden`, e.hidden === true, f.hidden === true);
    same(`edge ${e.id}.locked`, e.locked === true, f.locked === true);
    same(
      `edge ${e.id}.opacity`,
      opacityBack(e.style?.opacity),
      f.style?.opacity
    );
    same(
      `edge ${e.id}.labelFill`,
      groundBack(e.style?.labelFill),
      f.style?.labelFill
    );
    // Jumps as the default theme draws them: none on a curve or a
    // message, and a line's own `none` is draw.io's own default.
    const jumps = e.style?.jumps ?? 'none';
    same(
      `edge ${e.id}.jumps`,
      jumps === 'none' || message || routingBack(doc, e) === 'curved'
        ? undefined
        : jumps,
      f.style?.jumps
    );
  }
  const gotGroups = new Map((got.groups ?? []).map(g => [g.id, g]));
  for (const g of doc.groups ?? []) {
    const h = gotGroups.get(g.id);
    const held = [...doc.nodes, ...(doc.groups ?? [])].some(
      m => m.group === g.id
    );
    if (!h) {
      if (held || (g.frame !== false && !g.hidden))
        out.push(`group ${g.id}: missing`);
      continue;
    }
    const framed = g.frame !== false && !g.hidden;
    same(`group ${g.id}.frame`, framed, h.frame !== false);
    if (framed) {
      same(`group ${g.id}.label`, labelBack(g.label), h.label ?? '');
      same(
        `group ${g.id}.shadow`,
        g.style?.shadow === undefined ? undefined : DRAWIO_SHADOW,
        h.style?.shadow
      );
      same(
        `group ${g.id}.opacity`,
        opacityBack(g.style?.opacity),
        h.style?.opacity
      );
    }
    same(`group ${g.id}.group`, g.group, h.group);
  }
  return out;
}

/** Writes `doc`, reads it back, and gives what did not come back, or
 *  why it could not be written or read. */
export async function there(
  doc: DiagramDoc,
  options: ToDrawioOptions = {}
): Promise<string[]> {
  const prepared = await prepareRender(doc, options);
  if (prepared.status === 'empty') return [];
  if (prepared.status !== 'ok') return [`not drawn: ${prepared.status}`];
  // The colours the picture draws would read back stated: left out, so
  // what comes back is what the document said.
  const written = await toDrawio(doc, { themeColors: false, ...options });
  const failed = written.warnings.find(w => w.code === 'internal-error');
  if (failed) return [failed.message];
  const read = await fromDrawio(written.text);
  if (read.status !== 'ok') return [`read back as ${read.status}`];
  const valid = validateDoc(read.doc);
  if (!valid.ok) return [`invalid: ${JSON.stringify(valid.issues[0])}`];
  const internal = read.warnings.find(w => w.code === 'internal-error');
  if (internal) return [`reader: ${internal.message}`];
  return differences(prepared.doc, prepared.geometry, read.doc);
}

/**
 * A file there and back: written as one draw.io file and read whole, each
 * page gives back what the tables can say of its document, with its id,
 * its name (an unnamed page coming back as `Page-<n>`) and its links.
 */
export async function thereFile(
  file: DiagramFile,
  options: ToDrawioOptions = {}
): Promise<string[]> {
  const written = await toDrawio(file, { themeColors: false, ...options });
  const failed = written.warnings.find(w => w.code === 'internal-error');
  if (failed) return [failed.message];
  const read = await fromDrawioFile(written.text);
  if (read.status !== 'ok') return [`read back as ${read.status}`];
  const out: string[] = [];
  if (read.file.pages.length !== file.pages.length)
    out.push(`${read.file.pages.length} pages, not ${file.pages.length}`);
  for (let i = 0; i < file.pages.length; i++) {
    const page = file.pages[i] as DiagramFile['pages'][number];
    const got = read.file.pages[i];
    if (!got) continue;
    if (got.id !== page.id) out.push(`page ${i}: id ${got.id}`);
    const name = page.name || `Page-${i + 1}`;
    if (got.name !== name) out.push(`page ${i}: name ${got.name}`);
    const prepared = await prepareRender(page.doc, options);
    if (prepared.status === 'empty') continue;
    if (prepared.status !== 'ok') {
      out.push(`page ${i}: not drawn: ${prepared.status}`);
      continue;
    }
    for (const d of differences(prepared.doc, prepared.geometry, got.doc))
      out.push(`page ${i}: ${d}`);
  }
  return out;
}
