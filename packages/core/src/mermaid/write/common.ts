/**
 * What every Mermaid writer shares: the warning list, the lines being
 * written, label escaping, Mermaid ids, style declarations, and the fields
 * of a document no Mermaid type can carry.
 */
import { normalAngle } from '../../geometry/angle';
import type {
  BuiltinShape,
  DiagramDoc,
  DiagramEdge,
  DiagramGroup,
  DiagramNode,
  EdgeStyle,
  GroupStyle,
  NodeStyle,
  TextRun,
} from '../../model/types';

/** The stable codes a writer reports. Messages may change; codes do not. */
export const MERMAID_WRITE_WARNING_CODES = [
  /** The document is written as another Mermaid type than its kind names
   *  (a network or org chart as a flowchart). */
  'written-as',
  /** A field Mermaid cannot carry was left out: positions, sizes, palette
   *  colours, `meta`, lock and visibility flags, and the like. Reported
   *  once per kind of field. */
  'dropped',
  /** Written as the nearest thing Mermaid has: a shape, an arrowhead, a
   *  message type, a fragment operator. */
  'approximate',
  /** An id that is not a valid Mermaid id for the type was replaced. */
  'renamed-id',
  /** An element that cannot be written at all was left out: an edge whose
   *  end is not there, a fragment with no messages, a second parent in a
   *  mind map. */
  'skipped',
  /** Written as well as Mermaid allows, but reading the text back gives
   *  something else: a made-up id that will be renumbered, two start
   *  states in one scope that become one. */
  'not-reimported',
  /** The writer failed unexpectedly. Reported instead of throwing. */
  'internal-error',
  /** A shape of the host's own, which Mermaid cannot draw, was written as
   *  its stand-in. Reported once per shape, with `hostShape` saying what
   *  of its nodes was not carried. */
  'stand-in',
] as const;

/** A stable writer warning code. */
export type MermaidWriteWarningCode =
  (typeof MERMAID_WRITE_WARNING_CODES)[number];

/** Something the text cannot say as the document says it. */
export interface MermaidWriteWarning {
  code: MermaidWriteWarningCode;
  /** `warning` when the text leaves something out or says it otherwise;
   *  `info` for `renamed-id`, when only the name written changes. */
  severity: 'warning' | 'info';
  /** A sentence for people and models. Not stable. */
  message: string;
  /** The id of the element it is about, when it is about one. */
  id?: string;
  /** For `stand-in`: the shape, its stand-in and what was lost of its
   *  nodes, for an interface that says it in its own words. */
  hostShape?: HostShapeLoss;
}

/** What a `stand-in` warning is about: a host's shape, written as a
 *  built-in, and what of its nodes the text does not carry. */
export interface HostShapeLoss {
  /** The host's shape, `custom:<name>`. */
  shape: string;
  /** The built-in its nodes are written as: the definition's `standIn`, or
   *  `rect` without one or without the definition. */
  standIn: BuiltinShape;
  /** Its nodes, in document order. */
  nodes: string[];
  /** Those of its nodes with the host's settings under `meta`, which are
   *  not carried. */
  settings: string[];
  /** Those of its nodes that lines end at by one of the shape's own named
   *  points, which Mermaid has not; the lines keep their ends on the
   *  stand-in. */
  ports: string[];
  /** Whether the text names the shape, as a class Drawsmith's reader
   *  turns back into it. False for the types that have no classes
   *  (sequence and architecture diagrams). */
  named: boolean;
}

/** The warnings of one write, each said once. */
export class Notes {
  readonly list: MermaidWriteWarning[] = [];
  /** What the text leaves out: the id of each element skipped and the key
   *  of each kind of field dropped, for comparing one write with another. */
  readonly lost: Set<string> = new Set();
  /** The written name of each id the text holds under another name. */
  readonly names: Map<string, string> = new Map();
  private readonly seen = new Set<string>();

  /** Adds a warning; the same `key` (default: code, id and message) is
   *  reported once. */
  add(
    code: MermaidWriteWarningCode,
    message: string,
    id?: string,
    key?: string,
    hostShape?: HostShapeLoss
  ): void {
    const k = key ?? `${code}\u0000${id ?? ''}\u0000${message}`;
    if (this.seen.has(k)) return;
    this.seen.add(k);
    if (code === 'skipped' || code === 'dropped' || code === 'internal-error')
      this.lost.add(code === 'skipped' ? (id ?? k) : k);
    this.list.push({
      code,
      severity: code === 'renamed-id' ? 'info' : 'warning',
      message,
      ...(id === undefined ? {} : { id }),
      ...(hostShape === undefined ? {} : { hostShape }),
    });
  }

  /** An id written under another name, `as`, with the warning that says
   *  so. */
  renamed(id: string, as: string, message: string): void {
    this.names.set(id, as);
    this.add('renamed-id', message, id);
  }

  /** Elements the document names that Mermaid does not (messages,
   *  relations, notes): read back with the ids the import gives them.
   *  Reported once per kind, naming the first. */
  renumbered(what: string, id: string, as: string): void {
    this.add(
      'not-reimported',
      `Mermaid does not name ${what}; "${id}" and any other ${what} the document names itself are read back with the ids the import gives them ("${as}" for this one).`,
      id,
      `renumbered ${what}`
    );
  }

  /** Something written as the nearest thing Mermaid has: reported once per
   *  kind, naming the first element. */
  approx(what: string, id: string): void {
    this.add(
      'approximate',
      `${what} (first on "${id}").`,
      id,
      `approx ${what}`
    );
  }

  /** A field of one kind left out: reported once for the whole document,
   *  naming the first element that had it. */
  dropped(what: string, id?: string): void {
    this.add(
      'dropped',
      `${what} cannot be written in Mermaid and ${id === undefined ? 'was' : `was left out (first on "${id}")`}${id === undefined ? ' left out' : ''}.`,
      id,
      `dropped ${what}`
    );
  }

  /** A field that only says how a document of this type is shown, which
   *  the type has no word for and its reader leaves to the host (a board's
   *  reading direction): reported as `dropped`, and not counted as lost
   *  when this type is weighed against another. */
  droppedShown(what: string, id?: string): void {
    this.dropped(what, id);
    this.lost.delete(`dropped ${what}`);
  }
}

/** Lines of text with indentation. */
export class Lines {
  private readonly out: string[] = [];
  private depth = 0;

  line(s: string): void {
    this.out.push(`${'  '.repeat(this.depth)}${s}`);
  }
  open(s: string): void {
    this.line(s);
    this.depth++;
  }
  close(s?: string): void {
    this.depth = Math.max(0, this.depth - 1);
    if (s !== undefined) this.line(s);
  }
  indent(by: number): void {
    this.depth = Math.max(0, this.depth + by);
  }
  text(): string {
    return `${this.out.join('\n')}\n`;
  }
}

/**
 * Text for inside a Mermaid label or string: line breaks as `<br/>`, and the
 * characters that would end the string, start a tag or read as an entity
 * code written as entity codes, which every Mermaid type decodes.
 */
export function escapeText(s: string, extra = ''): string {
  let out = '';
  for (let i = 0; i < s.length; i++) {
    const c = s[i] as string;
    if (c === '\n') out += '<br/>';
    else if (c === '\r') continue;
    else if (c === '"') out += '#quot;';
    else if (c === '<') out += '#lt;';
    else if (c === '>') out += '#gt;';
    else if (
      (c === '#' || c === '&') &&
      /^#?[A-Za-z0-9]{1,10};/.test(s.slice(i + 1, i + 13))
    )
      out += c === '#' ? '#35;' : '#38;';
    else if (extra.includes(c)) out += `#${c.charCodeAt(0)};`;
    else out += c;
  }
  return out;
}

/** Tags a Mermaid label holds for a run's look, in the order opened. */
const RUN_TAGS: [keyof TextRun, string][] = [
  ['fontWeight', 'b'],
  ['italic', 'i'],
  ['underline', 'u'],
  ['strikethrough', 's'],
];

/**
 * A label's runs as Mermaid label text, escaped, each run's weight,
 * slant and lines as `<b>`, `<i>`, `<u>` and `<s>`, which every Mermaid
 * label reads. A weight below 600 is the label's own; a colour, size,
 * font or link inside a label, and a run that takes away its element's
 * slant or lines, are reported once as dropped (Mermaid groups the
 * report by what was lost).
 */
export function runsText(
  runs: readonly TextRun[],
  notes: Notes,
  id: string,
  what = 'label'
): string {
  let out = '';
  let lost = false;
  for (const r of runs) {
    const tags = RUN_TAGS.filter(([k]) =>
      k === 'fontWeight' ? (r.fontWeight ?? 0) >= 600 : r[k] === true
    ).map(([, t]) => t);
    if (
      r.textColor !== undefined ||
      r.fontScale !== undefined ||
      r.font !== undefined ||
      r.link !== undefined ||
      r.italic === false ||
      r.underline === false ||
      r.strikethrough === false ||
      (r.fontWeight !== undefined && r.fontWeight < 600)
    )
      lost = true;
    out += `${tags.map(t => `<${t}>`).join('')}${escapeText(r.text)}${tags
      .reverse()
      .map(t => `</${t}>`)
      .join('')}`;
  }
  if (lost)
    notes.dropped(
      `A colour, size, font, link, or a slant or line taken away, inside a ${what}`,
      id
    );
  return out;
}

/** A label as a person writes it inside brackets or bars, its runs as
 *  tags when it has any. */
export function quotedRuns(
  label: string,
  runs: readonly TextRun[] | undefined,
  notes: Notes,
  id: string,
  what?: string
): string {
  return runs ? `"${runsText(runs, notes, id, what)}"` : quoted(label);
}

/** A label as a person writes it inside brackets or bars: bare when it is
 *  plain words, quoted and escaped otherwise. */
export function quoted(s: string): string {
  return /^[\p{L}\p{N}][\p{L}\p{N}\p{M} _.,!?+*%':]*$/u.test(s) &&
    !/\s$/.test(s) &&
    !/^(end|subgraph)$/i.test(s)
    ? s
    : `"${escapeText(s)}"`;
}

/** Whether `s` holds a control character, which no Mermaid id may. */
export function hasControl(s: string): boolean {
  for (let i = 0; i < s.length; i++) if (s.charCodeAt(i) < 32) return true;
  return false;
}

/** Hands out ids: the document's own when `valid` accepts it, otherwise a
 *  readable replacement, unique among every id handed out. */
export class Ids {
  private readonly map = new Map<string, string>();
  private readonly used = new Set<string>();

  private readonly notes: Notes;
  private readonly valid: (id: string) => boolean;

  constructor(notes: Notes, valid: (id: string) => boolean) {
    this.notes = notes;
    this.valid = valid;
  }

  /** Reserves ids the text will hold anyway. */
  reserve(id: string): void {
    this.used.add(id);
  }

  get(id: string): string {
    const known = this.map.get(id);
    if (known !== undefined) return known;
    let out = id;
    // A valid id is its own: the document's ids are unique, and replacements
    // are chosen clear of every id reserved.
    if (!this.valid(id)) {
      const base =
        id
          .replace(/[^\p{L}\p{N}_]+/gu, '_')
          .replace(/^_+|_+$/g, '')
          .slice(0, 60) || 'id';
      out = this.valid(base) && !this.used.has(base) ? base : `${base}_1`;
      for (let n = 2; this.used.has(out) || !this.valid(out); n++)
        out = `${base}_${n}`;
      this.notes.renamed(
        id,
        out,
        `"${id.slice(0, 60)}" is not an id Mermaid can hold here; it is written as "${out}".`
      );
    }
    this.map.set(id, out);
    this.used.add(out);
    return out;
  }
}

/** A hex colour as Mermaid's styles write it, or undefined for a palette
 *  key, which follows the theme and has no Mermaid counterpart. */
export function hexOnly(c: string | undefined): string | undefined {
  return c?.startsWith('#') ? c : undefined;
}

/** `rgb(r, g, b)` or `rgba(...)` for a hex colour: Mermaid's `rect` and
 *  `box` read colours in that form. */
export function rgb(hex: string): string | undefined {
  const h = hex.slice(1);
  const full =
    h.length <= 4
      ? [...h].map(c => c + c).join('')
      : h.length === 6 || h.length === 8
        ? h
        : '';
  if (!/^[0-9a-fA-F]+$/.test(full)) return undefined;
  const n = (i: number): number => Number.parseInt(full.slice(i, i + 2), 16);
  if (full.length === 6) return `rgb(${n(0)}, ${n(2)}, ${n(4)})`;
  const a = Math.round((n(6) / 255) * 1000) / 1000;
  return `rgba(${n(0)}, ${n(2)}, ${n(4)}, ${a})`;
}

/** The pattern a dashed outline is written with: the default theme's
 *  dash for lines, which is what the document draws it in. */
const OUTLINE_DASH = '4 4';

/** The pattern a dotted line or outline is written with: the default
 *  theme's dot for lines, which the reader takes back as dotted. */
export const OUTLINE_DOT = '1.5 3';

/**
 * A node, group or edge style as Mermaid declarations, the reverse of how
 * the import reads them: `color` is the outline (`stroke`), `textColor` the
 * label (`color`). Palette colours and properties Mermaid has no name for
 * are reported and left out.
 */
export function declarations(
  style: (NodeStyle & GroupStyle & EdgeStyle) | undefined,
  edge: boolean,
  notes: Notes,
  id: string
): string[] {
  if (!style) return [];
  const out: string[] = [];
  const color = (name: string, value: string | undefined): void => {
    if (value === undefined) return;
    const hex = hexOnly(value);
    if (hex) out.push(`${name}:${hex}`);
    else notes.dropped('A palette colour (it follows the theme)', id);
  };
  if (!edge) color('fill', style.fill);
  color('stroke', style.color);
  color('color', style.textColor);
  if (style.strokeWidth !== undefined)
    out.push(
      style.strokeWidth === 0 && !edge
        ? 'stroke:none'
        : `stroke-width:${style.strokeWidth}px`
    );
  if (!edge && style.dash !== undefined)
    out.push(
      `stroke-dasharray:${
        !style.dash
          ? '0'
          : style.dashStyle === 'dotted'
            ? OUTLINE_DOT
            : OUTLINE_DASH
      }`
    );
  if (!edge && style.radius !== undefined) out.push(`rx:${style.radius}px`);
  if (style.fontSize !== undefined) out.push(`font-size:${style.fontSize}px`);
  if (style.fontWeight !== undefined)
    out.push(`font-weight:${style.fontWeight}`);
  if (style.font !== undefined) out.push(`font-family:${style.font}`);
  if (style.italic !== undefined)
    out.push(`font-style:${style.italic ? 'italic' : 'normal'}`);
  if (style.underline !== undefined || style.strikethrough !== undefined) {
    const lines = [
      ...(style.underline ? ['underline'] : []),
      ...(style.strikethrough ? ['line-through'] : []),
    ];
    out.push(`text-decoration:${lines.join(' ') || 'none'}`);
  }
  for (const k of [
    'opacity',
    'labelFill',
    'gradient',
    'jumps',
    'shadow',
    'padding',
    'align',
    'valign',
    'iconColor',
    'iconSize',
    'iconGap',
  ] as const)
    if ((style as NodeStyle & EdgeStyle)[k] !== undefined)
      notes.dropped(`The style property "${k}"`, id);
  return out;
}

/** The fields every element may carry that no Mermaid type holds. */
const NODE_FIELDS: [keyof DiagramNode, string][] = [
  ['labelRuns', 'Formatting inside a label'],
  ['x', 'A position'],
  ['y', 'A position'],
  ['room', 'A position'],
  ['drop', 'A position'],
  ['w', 'A size'],
  ['h', 'A size'],
  ['angle', 'An angle'],
  ['name', 'A display name'],
  ['locked', 'A lock'],
  ['hidden', 'Hiding'],
  ['meta', 'Host data (meta)'],
];
const EDGE_FIELDS: [keyof DiagramEdge, string][] = [
  ['labelRuns', 'Formatting inside a label'],
  ['fromLabelRuns', 'Formatting inside a label'],
  ['toLabelRuns', 'Formatting inside a label'],
  ['waypoints', 'A bend point'],
  ['fromPort', 'A port'],
  ['toPort', 'A port'],
  ['fromAt', 'A place on a side'],
  ['toAt', 'A place on a side'],
  ['labelAt', "A label's place"],
  ['labelOffset', "A label's place"],
  ['name', 'A display name'],
  ['locked', 'A lock'],
  ['meta', 'Host data (meta)'],
  ['loopSide', 'A loop side'],
  ['y', 'A position'],
  ['room', 'A position'],
];
const GROUP_FIELDS: [keyof DiagramGroup, string][] = [
  ['labelRuns', 'Formatting inside a title'],
  ['x', 'A position'],
  ['w', 'A size'],
  [
    'frame',
    'A group not drawn as a frame (it is written as a subgraph, which Mermaid draws)',
  ],
  ['collapsed', 'Collapsing'],
  ['hidden', 'Hiding'],
  ['name', 'A display name'],
  ['locked', 'A lock'],
  ['layout', 'A group that lays out its own members'],
  ['meta', 'Host data (meta)'],
];

/** Reports the fields of `item` in `skip`-less `fields` that it holds. */
export function droppedFields<T extends object>(
  item: T & { id: string },
  fields: [keyof T, string][],
  notes: Notes,
  keep: readonly (keyof T)[] = []
): void {
  for (const [k, what] of fields)
    if (item[k] !== undefined && !keep.includes(k))
      notes.dropped(what, item.id);
}

export function nodeFields(
  n: DiagramNode,
  notes: Notes,
  keep: readonly (keyof DiagramNode)[] = []
): void {
  // An angle of 0 is no turn, the same as none.
  const still = n.angle !== undefined && normalAngle(n.angle) === 0;
  droppedFields(n, NODE_FIELDS, notes, still ? [...keep, 'angle'] : keep);
  // Absent and false mean the same: only a backdrop, or a folded branch,
  // is lost.
  if (n.backdrop === true) notes.dropped('A backdrop', n.id);
  if (n.collapsed === true) notes.dropped('A folded branch', n.id);
  // Mermaid has no mirror: a flip set is lost, one set false says nothing.
  if (n.flipX === true || n.flipY === true) notes.dropped('A flip', n.id);
}
export function edgeFields(
  e: DiagramEdge,
  notes: Notes,
  keep: readonly (keyof DiagramEdge)[] = []
): void {
  droppedFields(e, EDGE_FIELDS, notes, keep);
  // Dashed is what absent says: only dots are lost.
  if (e.dashStyle === 'dotted' && !keep.includes('dashStyle'))
    notes.dropped('A dotted line (it is written dashed)', e.id);
}
export function groupFields(
  g: DiagramGroup,
  notes: Notes,
  keep: readonly (keyof DiagramGroup)[] = []
): void {
  // `frame: true` is the default, which a subgraph says already.
  droppedFields(
    g,
    GROUP_FIELDS,
    notes,
    g.frame === false ? keep : [...keep, 'frame']
  );
}

/** Document-level fields no Mermaid type holds. */
export function docFields(doc: DiagramDoc, notes: Notes): void {
  if (doc.layout !== undefined) notes.dropped('The layout name');
  if (doc.background !== undefined) notes.dropped('The background colour');
  if (doc.oneSided === true) notes.dropped('Branches on one side');
  if (doc.meta !== undefined) notes.dropped('Host data (meta)');
}

/** The groups by their parent (`undefined` for the top), siblings in
 *  document order. A parent that is missing, or that leads round a loop,
 *  counts as none. */
export function groupTree(
  groups: readonly DiagramGroup[]
): Map<string | undefined, DiagramGroup[]> {
  const byId = new Map(groups.map(g => [g.id, g]));
  const parentOf = (g: DiagramGroup): string | undefined => {
    const p = g.group;
    if (p === undefined || !byId.has(p)) return undefined;
    const seen = new Set<string>([g.id]);
    for (
      let q: string | undefined = p;
      q !== undefined;
      q = byId.get(q)?.group
    ) {
      if (seen.has(q)) return undefined;
      seen.add(q);
    }
    return p;
  };
  const out = new Map<string | undefined, DiagramGroup[]>();
  for (const g of groups) {
    const p = parentOf(g);
    out.set(p, [...(out.get(p) ?? []), g]);
  }
  return out;
}
