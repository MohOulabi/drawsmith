/**
 * A document to a draw.io file. The document is measured and laid out as
 * a picture of it is, and each node, frame and line is written where that
 * picture draws it: boxes, the bends of every line and where its labels
 * sit. Shapes, arrowheads and routing are written from the reader's own
 * tables, so what the reader understands comes back as it went.
 */

import { docIconSet, regionOf } from '../../document';
import { readPageLink } from '../../file/links';
import type { DiagramFile } from '../../file/types';
import { type Flips, flipFields, mirrorPoint } from '../../geometry/flip';
import type { EdgePath, Geometry, Rect } from '../../geometry/types';
import type {
  ArrowHead,
  BuiltinShape,
  Color,
  DashStyle,
  DiagramDoc,
  DiagramEdge,
  DiagramGroup,
  DiagramNode,
  EdgeStyle,
  FontName,
  FontWeight,
  GradientDirection,
  GroupStyle,
  NodeStyle,
  Point,
  Routing,
  TextRun,
} from '../../model/types';
import { prepareRender } from '../../render';
import { combineIcons, type Scene, type SceneElement } from '../../svg';
import type { DrawingOptions } from '../../svg/drawing-options';
import type { IconGlyph, IconSet } from '../../svg/icons';
import type { TextMeasurer } from '../../text/interface';
import { DEFAULT_THEME, type Theme, themeVariables } from '../../theme';
import {
  DRAWIO_DOT,
  writeHead,
  writeJump,
  writeRouting,
  writeShape,
} from '../tables';
import {
  attr,
  fraction,
  hasNonXml,
  htmlAttr,
  htmlLabel,
  num,
  StyleText,
} from './text';
import { type DrawioWriteWarning, WriteNotes } from './warnings';

/** Options for `toDrawio`: what drawing the document takes, since it is
 *  laid out as a picture of it is, and the measurer its text is sized
 *  with. */
export interface ToDrawioOptions extends DrawingOptions {
  /** Measures text. Absent: the bundled font's tables, as
   *  `renderDiagram` measures. */
  measurer?: TextMeasurer | undefined;
  /** Whether the colours the picture draws are written for everything the
   *  document leaves to the theme: fills, outlines, text, lines, a frame's
   *  tint and the page, in the theme's light colours, so the file looks as
   *  the picture does. Read back, those colours are stated in the document.
   *  False writes only the colours the document states, and leaves the
   *  rest to draw.io's own. Absent: true. */
  themeColors?: boolean | undefined;
}

/** What `toDrawio` returns. */
export interface ToDrawioResult {
  /** The draw.io file: uncompressed XML with one page for a document, and
   *  one for each page of a file, ending with a line break. */
  text: string;
  /** What the file cannot say as the document says it, in the order
   *  found, each said once. */
  warnings: DrawioWriteWarning[];
}

/** The built-in shapes, for telling a host's name from a built-in. */
const BUILTINS: ReadonlySet<string> = new Set<BuiltinShape>([
  'rect',
  'round',
  'stadium',
  'diamond',
  'ellipse',
  'circle',
  'hexagon',
  'parallelogram',
  'cylinder',
  'document',
  'note',
  'icon',
  'lifeline',
  'fragment',
  'bar',
  'initial',
  'final',
  'sendSignal',
  'receiveSignal',
  'hourglass',
  'predefined',
  'manualInput',
  'manualOp',
  'delay',
  'display',
  'storedData',
  'internalStorage',
  'offPage',
  'merge',
  'or',
  'summing',
  'card',
  'tape',
  'multiDoc',
  'package',
  'component',
  'lollipop',
  'socket',
  'boundary',
  'control',
  'entityCircle',
  'triangle',
  'trapezoid',
  'cross',
  'star',
  'cloud',
  'callout',
  'step',
  'cube',
  'queue',
  'arrowRight',
  'arrowLeft',
  'arrowBi',
  'text',
]);

/** The families written for the theme's font keys; `sans` and `rounded`
 *  are left to draw.io's own font. */
const FONT_FAMILIES: Readonly<Record<string, string>> = {
  serif: 'Times New Roman',
  mono: 'Courier New',
};

/** The size a node is written at when nothing gives it one. */
const FALLBACK = { w: 120, h: 60 };

/** The height of the row draw.io gives the name under its actor figure,
 *  which its reader adds back. */
const ACTOR_LABEL_ROW = 28;

/** The height of a separator between a box's compartments. */
const SEPARATOR = 8;

/** One element written: the cell's lines and its place on the page. */
interface Placed {
  /** The id of the cell it is written as. */
  readonly cell: string;
  /** Its box on the page, before turning. */
  readonly box: Rect;
}

/** Everything one write needs. */
class Writer {
  readonly lines: string[] = [];
  readonly root: string;
  readonly layer: string;
  private readonly taken = new Set<string>();
  private readonly nodeBox = new Map<
    string,
    Rect & { angle?: number } & Flips
  >();
  private readonly groupBox = new Map<string, Rect>();
  private readonly placed = new Map<string, Placed>();
  private readonly groups = new Map<string, DiagramGroup>();
  private readonly lifelines = new Set<string>();
  private readonly icons: IconSet | undefined;
  private readonly definitions = new Map<string, BuiltinShape | undefined>();
  private bad = false;
  private spaced = false;
  private rowSpaced = false;

  readonly doc: DiagramDoc;
  readonly geometry: Geometry;
  readonly theme: Theme;
  readonly notes: WriteNotes;
  /** The colours the picture draws, by element, when they are written. */
  private readonly drawn: Map<string, DrawnColors> | undefined;
  private readonly page: string | undefined;
  /** The ids of the pages of the file being written, whose links become
   *  draw.io's links to a page. */
  linkPages: ReadonlySet<string> | undefined;

  constructor(
    doc: DiagramDoc,
    geometry: Geometry,
    theme: Theme,
    options: ToDrawioOptions,
    notes: WriteNotes,
    scene?: Scene
  ) {
    this.doc = doc;
    this.geometry = geometry;
    this.theme = theme;
    this.notes = notes;
    const picture = scene ? pictureColors(scene, theme) : undefined;
    this.drawn = picture?.colors;
    this.page = picture?.page;
    for (const el of [...doc.nodes, ...doc.edges, ...(doc.groups ?? [])])
      this.taken.add(el.id);
    this.root = this.mint('0', 'drawsmith-root');
    this.layer = this.mint('1', 'drawsmith-layer');
    for (const g of doc.groups ?? []) this.groups.set(g.id, g);
    for (const n of doc.nodes)
      if (n.shape === 'lifeline') this.lifelines.add(n.id);
    for (const b of geometry.nodes) {
      const stem = this.lifelines.has(b.id) ? (b.stem ?? 0) : 0;
      this.nodeBox.set(b.id, {
        x: b.x,
        y: b.y,
        w: b.w,
        h: b.h + stem,
        ...(b.angle ? { angle: b.angle } : {}),
        ...flipFields(b),
      });
    }
    for (const b of geometry.groups) this.groupBox.set(b.id, b);
    const own = docIconSet(doc);
    this.icons =
      own && options.icons
        ? combineIcons([own, options.icons])
        : (own ?? options.icons);
    for (const d of options.shapes ?? [])
      if (d && typeof d.name === 'string' && !this.definitions.has(d.name))
        this.definitions.set(
          d.name,
          typeof d.standIn === 'string' && BUILTINS.has(d.standIn)
            ? d.standIn
            : undefined
        );
  }

  /** An id no element has: `want` when it is free, else `base` with a
   *  number after it. */
  mint(want: string, base: string): string {
    let id = want;
    for (let i = 2; this.taken.has(id); i++) id = `${base}-${i}`;
    this.taken.add(id);
    return id;
  }

  /** Text as an attribute value, saying once that characters XML cannot
   *  hold were left out. */
  text(value: string, id: string): string {
    if (!this.bad && hasNonXml(value)) {
      this.bad = true;
      this.notes.dropped('characters an XML file cannot hold', id);
    }
    return attr(value);
  }

  /** A label as draw.io's HTML label, saying once when reading it back
   *  will not keep its spaces: draw.io shows a run of spaces as one and
   *  trims each line, and so does the reader. */
  label(text: string, id: string, runs?: readonly TextRun[]): string {
    if (runs) return this.runsLabel(runs, id);
    const html = htmlLabel(text);
    if (html !== text && !this.spaced) {
      const lines = text.replace(/\r\n?/g, '\n').split('\n');
      if (
        lines.some(l => /^\s|\s$|\s{2}|\t/.test(l)) ||
        (lines.length > 1 &&
          (lines[0]?.trim() === '' || lines[lines.length - 1]?.trim() === ''))
      ) {
        this.spaced = true;
        this.notes.add(
          'not-reimported',
          `Runs of spaces, spaces at the ends of lines and empty first or last lines in a label read back as draw.io shows them, one space and trimmed (first on "${id}").`,
          id,
          'label spaces'
        );
      }
    }
    return html;
  }

  /** A label's runs as draw.io's HTML: bold, italic, underline and line
   *  through as `b`, `i`, `u` and `strike`, a colour and a font as `font`,
   *  a size as a `span` of its own size in pixels, a link as `a` (a link
   *  to a page of the file as draw.io's link to it). */
  runsLabel(runs: readonly TextRun[], id: string): string {
    let out = '';
    for (const r of runs) {
      const open: string[] = [];
      const close: string[] = [];
      const wrap = (o: string, c: string) => {
        open.push(o);
        close.unshift(c);
      };
      if (r.link !== undefined)
        wrap(`<a href="${htmlAttr(this.linkOf(r.link))}">`, '</a>');
      if (r.textColor !== undefined || r.font !== undefined) {
        const color =
          r.textColor === undefined
            ? ''
            : ` color="${this.color(r.textColor, id).hex}"`;
        const face = r.font === undefined ? '' : ` face="${htmlAttr(r.font)}"`;
        wrap(`<font${color}${face}>`, '</font>');
      }
      if (r.fontScale !== undefined)
        wrap(
          `<span style="font-size:${num(Math.round(this.theme.node.fontSize * r.fontScale * 100) / 100)}px">`,
          '</span>'
        );
      if ((r.fontWeight ?? 0) >= 600) wrap('<b>', '</b>');
      if (r.italic) wrap('<i>', '</i>');
      if (r.underline) wrap('<u>', '</u>');
      if (r.strikethrough) wrap('<strike>', '</strike>');
      if (
        r.italic === false ||
        r.underline === false ||
        r.strikethrough === false ||
        (r.fontWeight !== undefined && r.fontWeight < 600)
      )
        this.notes.approx(
          "A run that takes away its label's slant, line or weight is written as the rest of the label",
          id
        );
      out += `${open.join('')}${htmlLabel(r.text)}${close.join('')}`;
    }
    return out;
  }

  // Colours.

  /** A colour as draw.io writes it, six hex digits, and its opacity from
   *  0 to 100 when it has one below 100. A palette key is the theme's
   *  light colour. */
  color(c: Color, id?: string): { hex: string; opacity?: number } {
    let v = c as string;
    if (!v.startsWith('#')) {
      const fixed =
        this.theme.light.palette[c as keyof Theme['light']['palette']];
      this.notes.approx(
        "Palette colours are written as the theme's light colours, so they no longer follow the theme",
        id
      );
      v = fixed ?? '#000000';
    }
    let hex = v.toLowerCase();
    if (/^#[0-9a-f]{3,4}$/.test(hex))
      hex = `#${[...hex.slice(1)].map(ch => ch + ch).join('')}`;
    if (!/^#[0-9a-f]{6}([0-9a-f]{2})?$/.test(hex)) return { hex: '#000000' };
    if (hex.length === 9) {
      const opacity =
        Math.round((Number.parseInt(hex.slice(7), 16) / 255) * 10_000) / 100;
      return opacity >= 100
        ? { hex: hex.slice(0, 7) }
        : { hex: hex.slice(0, 7), opacity };
    }
    return { hex };
  }

  /** Writes a colour to `key`, and its opacity to `opacityKey`. */
  paint(
    style: StyleText,
    c: Color | undefined,
    key: string,
    opacityKey: string,
    id: string
  ): void {
    if (c === undefined) return;
    const { hex, opacity } = this.color(c, id);
    if (key === 'fillColor' && opacity === 0 && hex === '#ffffff') {
      style.set(key, 'none');
      return;
    }
    style.set(key, hex);
    if (opacity !== undefined) style.set(opacityKey, opacity);
  }

  /** The font fields node, frame and line styles share. */
  font(
    style: StyleText,
    s: {
      font?: FontName;
      fontSize?: number;
      fontWeight?: FontWeight;
      italic?: boolean;
      underline?: boolean;
      strikethrough?: boolean;
    },
    id: string
  ): void {
    if (s.fontSize !== undefined) style.set('fontSize', s.fontSize);
    const bits =
      ((s.fontWeight ?? 0) >= 600 ? 1 : 0) |
      (s.italic ? 2 : 0) |
      (s.underline ? 4 : 0) |
      (s.strikethrough ? 8 : 0);
    if (bits) style.set('fontStyle', bits);
    if (s.fontWeight !== undefined) {
      if (s.fontWeight === 500 || s.fontWeight === 600)
        this.notes.approx(
          'Font weights between regular and bold are written as the nearer of the two',
          id
        );
    }
    if (s.font !== undefined) {
      if (s.font === 'sans') return;
      if (s.font === 'serif' || s.font === 'mono' || s.font === 'rounded') {
        const family = FONT_FAMILIES[s.font];
        if (family) style.set('fontFamily', family);
        this.notes.approx(
          `The theme's font keys are written as a family draw.io has, or as its own font`,
          id
        );
      } else style.set('fontFamily', s.font);
    }
  }

  /** What every box style shares: outline, fill, text, opacity, shadow. */
  boxStyle(
    style: StyleText,
    s: NodeStyle | GroupStyle | undefined,
    id: string
  ): void {
    if (!s) return;
    this.paint(style, s.fill, 'fillColor', 'fillOpacity', id);
    if (s.gradient !== undefined && !style.has('fillColor', 'none')) {
      // draw.io has one opacity for the fill and its second colour.
      const { hex, opacity } = this.color(s.gradient, id);
      style.set('gradientColor', hex);
      const under = s.fill?.startsWith('#') ? this.color(s.fill) : undefined;
      if (opacity !== under?.opacity)
        this.notes.approx(
          "A fill's second colour is written at the fill's opacity",
          id
        );
      const way = GRADIENT_WAYS[s.gradientDirection ?? 'bottom'];
      if (way !== 'south') style.set('gradientDirection', way);
    }
    if (s.strokeWidth === 0) style.set('strokeColor', 'none');
    else {
      this.paint(style, s.color, 'strokeColor', 'strokeOpacity', id);
      if (s.strokeWidth !== undefined) style.set('strokeWidth', s.strokeWidth);
    }
    this.paint(style, s.textColor, 'fontColor', 'textOpacity', id);
    this.font(style, s, id);
    if (s.dash === true) this.dashed(style, '', s.dashStyle);
    if (s.opacity !== undefined && s.opacity < 1)
      style.set('opacity', Math.round(s.opacity * 100));
    if (s.shadow !== undefined) {
      style.set('shadow', '1');
      this.notes.approx(
        "Shadows are written as draw.io's one shadow, not the theme's",
        id
      );
    }
  }

  /** Writes a dashed outline in the pattern the picture draws it in:
   *  `base`, else the theme's dash for lines; dotted, draw.io's pattern
   *  of dots (`DRAWIO_DOT`). */
  dashed(style: StyleText, base: string, how?: DashStyle): void {
    const pattern = base.trim() || this.theme.edge.dash.trim();
    if (pattern === '') return;
    style.set('dashed', '1');
    style.set('dashPattern', how === 'dotted' ? DRAWIO_DOT : pattern);
  }

  /** Writes the colours the picture draws for `key` (`node:<id>`,
   *  `frame:<id>`, `edge:<id>`) wherever the style has none of its own. */
  pictureColors(
    style: StyleText,
    key: string,
    parts: {
      fill?: string;
      stroke?: string;
      text?: string;
      back?: string;
      row?: string;
    }
  ): void {
    const c = this.drawn?.get(key);
    if (!c) return;
    for (const [part, styleKey] of Object.entries(parts) as [
      keyof DrawnColors,
      string,
    ][]) {
      const value = c[part];
      if (value === undefined || style.has(styleKey)) continue;
      const { hex, opacity } = this.color(value as Color);
      style.set(styleKey, hex);
      if (opacity !== undefined) {
        const of = OPACITY_KEYS[styleKey];
        if (of && !style.has(of)) style.set(of, opacity);
      }
    }
  }

  // Places.

  /** The box a node is written at: where the picture draws it, else where
   *  the document puts it, else at the top left of the drawing. */
  boxOfNode(n: DiagramNode): Rect & { angle?: number } {
    const drawn = this.nodeBox.get(n.id);
    if (drawn) return drawn;
    const b = this.geometry.bounds;
    return {
      x: n.x ?? b.x,
      y: n.y ?? b.y,
      w: n.w ?? FALLBACK.w,
      h: n.h ?? FALLBACK.h,
    };
  }

  /** Every group's box: its frame where the picture draws one, else the
   *  box round what it holds. */
  groupBoxes(): Map<string, Rect | undefined> {
    const out = new Map<string, Rect | undefined>();
    const kids = new Map<string, { nodes: DiagramNode[]; groups: string[] }>();
    for (const g of this.doc.groups ?? [])
      kids.set(g.id, { nodes: [], groups: [] });
    for (const n of this.doc.nodes)
      if (n.group !== undefined) kids.get(n.group)?.nodes.push(n);
    for (const g of this.doc.groups ?? [])
      if (g.group !== undefined) kids.get(g.group)?.groups.push(g.id);
    const visit = (id: string, depth: number): Rect | undefined => {
      if (out.has(id)) return out.get(id);
      const drawn = this.groupBox.get(id);
      if (drawn || depth > 64) {
        out.set(id, drawn);
        return drawn;
      }
      const k = kids.get(id);
      let box: Rect | undefined;
      const grow = (b: Rect | undefined) => {
        if (!b) return;
        if (!box) {
          box = { ...b };
          return;
        }
        const x = Math.min(box.x, b.x);
        const y = Math.min(box.y, b.y);
        box = {
          x,
          y,
          w: Math.max(box.x + box.w, b.x + b.w) - x,
          h: Math.max(box.y + box.h, b.y + b.h) - y,
        };
      };
      for (const n of k?.nodes ?? []) grow(this.nodeBox.get(n.id));
      for (const g of k?.groups ?? []) grow(visit(g, depth + 1));
      out.set(id, box);
      return box;
    };
    for (const g of this.doc.groups ?? []) visit(g.id, 0);
    return out;
  }

  /** The cell a member is written inside, and where that cell starts. */
  parentOf(group: string | undefined): { cell: string; x: number; y: number } {
    const p = group === undefined ? undefined : this.placed.get(group);
    return p
      ? { cell: p.cell, x: p.box.x, y: p.box.y }
      : { cell: this.layer, x: 0, y: 0 };
  }

  // Cells.

  /** Writes one vertex: its cell (in a `UserObject` when it has a link)
   *  and its geometry, relative to its parent. */
  vertex(
    id: string,
    label: string,
    style: StyleText,
    parent: { cell: string; x: number; y: number },
    box: Rect,
    flags: {
      hidden?: boolean;
      collapsed?: boolean;
      link?: string;
      connectable?: boolean;
    },
    children: (indent: string) => void = () => {},
    indent = '        '
  ): void {
    const geometry = `<mxGeometry${box.x - parent.x ? ` x="${num(box.x - parent.x)}"` : ''}${box.y - parent.y ? ` y="${num(box.y - parent.y)}"` : ''} width="${num(box.w)}" height="${num(box.h)}" as="geometry" />`;
    const rest = `style="${attr(style.toString())}"${flags.hidden ? ' visible="0"' : ''} vertex="1"${flags.connectable === false ? ' connectable="0"' : ''}${flags.collapsed ? ' collapsed="1"' : ''} parent="${this.text(parent.cell, id)}"`;
    const value = this.text(label, id);
    if (flags.link !== undefined) {
      this.lines.push(
        `${indent}<UserObject label="${value}" link="${this.text(flags.link, id)}" id="${this.text(id, id)}">`,
        `${indent}  <mxCell ${rest}>`,
        `${indent}    ${geometry}`,
        `${indent}  </mxCell>`,
        `${indent}</UserObject>`
      );
    } else {
      this.lines.push(
        `${indent}<mxCell id="${this.text(id, id)}" value="${value}" ${rest}>`,
        `${indent}  ${geometry}`,
        `${indent}</mxCell>`
      );
    }
    children(indent);
  }

  /** The groups, outer first and in `groups` order at one depth. */
  writeGroups(): void {
    const groups = this.doc.groups ?? [];
    const depth = (g: DiagramGroup): number => {
      let d = 0;
      for (let at = g.group; at !== undefined && d < 64; d++)
        at = this.groups.get(at)?.group;
      return d;
    };
    const order = groups
      .map((g, i) => ({ g, i, d: depth(g) }))
      .sort((a, b) => a.d - b.d || a.i - b.i)
      .map(x => x.g);
    const boxes = this.groupBoxes();
    const locked = new Set<string>();
    for (const g of order) {
      const box = boxes.get(g.id);
      const parent = this.parentOf(g.group);
      const framed = g.frame !== false && !g.hidden;
      if (g.hidden && g.frame !== false)
        this.notes.add(
          'not-reimported',
          `The hidden frame "${g.id}" is written as a group that is not drawn, because draw.io hides what a hidden container holds. It reads back as a group with no frame.`,
          g.id
        );
      if (g.name !== undefined) this.notes.dropped('display names', g.id);
      if (g.meta !== undefined) this.notes.dropped('host data (`meta`)', g.id);
      const style = new StyleText(framed ? this.frameStart(g) : 'group');
      if (framed) {
        this.boxStyle(style, g.style, g.id);
        // A frame the theme dashes is drawn in the theme's frame dash.
        if (g.style?.dash !== false && this.theme.frame.dash.trim() !== '')
          this.dashed(style, this.theme.frame.dash, g.style?.dashStyle);
        this.pictureColors(style, `frame:${g.id}`, {
          fill: 'fillColor',
          stroke: 'strokeColor',
          text: 'fontColor',
        });
        style.set('container', '1');
      }
      if (g.locked) {
        style.set('locked', '1');
        locked.add(g.id);
      }
      const at = box ?? { x: parent.x, y: parent.y, w: 0, h: 0 };
      const held = [...this.doc.nodes, ...groups].some(m => m.group === g.id);
      if (!held && !framed)
        this.notes.add(
          'not-reimported',
          `The group "${g.id}" holds nothing and is not drawn, so it reads back as nothing, and so do the lines that end at it.`,
          g.id
        );
      this.vertex(
        g.id,
        framed ? this.label(g.label ?? '', g.id, g.labelRuns) : '',
        style,
        parent,
        at,
        {
          ...(g.collapsed && framed ? { collapsed: true } : {}),
          ...(framed ? {} : { connectable: false }),
        }
      );
      if (!framed && g.label)
        this.notes.dropped('the title of a group that is not drawn', g.id);
      this.placed.set(g.id, { cell: g.id, box: at });
    }
    const first = [...locked].find(id =>
      [...this.doc.nodes, ...groups].some(m => m.group === id)
    );
    if (first !== undefined)
      this.notes.add(
        'not-reimported',
        `draw.io locks what a locked group holds, so the members of "${first}" and of any other locked group read back locked themselves.`,
        first,
        'locked members'
      );
  }

  /** The start of a frame's style: a box holding its title at its top
   *  left, with the theme's corners. */
  frameStart(g: DiagramGroup): string {
    const radius = g.style?.radius ?? this.theme.frame.radius;
    const corners =
      radius > 0
        ? `rounded=1;absoluteArcSize=1;arcSize=${num(radius * 2)}`
        : 'rounded=0';
    return `${corners};whiteSpace=wrap;html=1;verticalAlign=top;align=left;spacingLeft=${num(this.theme.frame.titleInset)};spacingTop=${num(this.theme.frame.titlePad)}`;
  }

  /** The nodes, in `nodes` order with backdrops first, so draw.io paints
   *  them as the picture does. They come before the lines, so every cell a
   *  line names is written before it. */
  writeNodes(): void {
    const nodes = [
      ...this.doc.nodes.filter(n => n.backdrop),
      ...this.doc.nodes.filter(n => !n.backdrop),
    ];
    for (const n of nodes) this.writeNode(n);
  }

  /** The fields of a node draw.io has no place for. */
  dropNodeFields(n: DiagramNode): void {
    if (n.name !== undefined) this.notes.dropped('display names', n.id);
    if (n.meta !== undefined) this.notes.dropped('host data (`meta`)', n.id);
    if (n.backdrop) this.notes.dropped('the backdrop flag', n.id);
    if (n.collapsed) this.notes.dropped("a node's folded branch", n.id);
    // Fields that only say where a part is drawn or in what order (when a
    // lifeline starts and ends, which lifelines a note or a fragment
    // spans, the side a note sits on) are carried whole by the places
    // written, and give no warning. Words are not.
    if (n.guard !== undefined || n.branches !== undefined)
      this.notes.dropped(
        "a fragment's guard and the labels of its sections",
        n.id
      );
    const s = n.style;
    if (
      s &&
      (s.iconColor !== undefined ||
        s.iconSize !== undefined ||
        s.iconGap !== undefined ||
        s.iconPlace !== undefined)
    )
      this.notes.dropped("an icon's colour, size and place", n.id);
  }

  writeNode(n: DiagramNode): void {
    this.dropNodeFields(n);
    let box = this.boxOfNode(n);
    const parent = this.parentOf(n.group);
    let shape = n.shape ?? 'rect';
    if (shape.startsWith('custom:')) {
      const standIn = this.definitions.get(shape) ?? 'rect';
      this.notes.add(
        'stand-in',
        `draw.io cannot draw the host's shape ${shape}, so its nodes are written as ${standIn}.`,
        n.id,
        `stand-in ${shape}`,
        { given: shape, drawnAs: standIn }
      );
      shape = standIn;
    }
    if (!BUILTINS.has(shape)) shape = 'rect';
    if (shape === 'rect' && (n.style?.radius ?? 0) > 0) shape = 'round';
    let label = n.label ?? '';
    if (n.stereotype !== undefined) {
      label = `«${n.stereotype}»${label ? `\n${label}` : ''}`;
      this.notes.approx(
        'A stereotype is written as the first line of the title',
        n.id
      );
    }
    if (n.compartments?.some(c => c.length > 0)) {
      this.writeBox(n, label, shape, box, parent);
      return;
    }
    let style: StyleText;
    const glyph =
      shape === 'icon' || n.icon !== undefined ? this.glyph(n.icon) : undefined;
    if (shape === 'icon' && glyph && n.icon !== 'actor') {
      // The picture alone, its label under it as draw.io places it.
      const side = Math.min(box.w, this.theme.node.glyphSize, box.h);
      style = new StyleText(
        'shape=image;verticalLabelPosition=bottom;verticalAlign=top;imageAspect=0;aspect=fixed'
      );
      style.set(
        'image',
        `data:image/svg+xml,${base64(glyphSvg(glyph, this.iconColor(n)))}`
      );
      box = { x: box.x + (box.w - side) / 2, y: box.y, w: side, h: side };
    } else if (shape === 'icon' && n.icon !== undefined && n.icon !== 'actor') {
      this.notes.dropped('an icon that no icon set given has', n.id);
      style = new StyleText(writeShape('text').style);
    } else {
      if (n.icon !== undefined && shape !== 'icon')
        this.notes.dropped('an icon inside a shape', n.id);
      const written = writeShape(shape as BuiltinShape);
      if (written.fit !== 'exact')
        this.notes.add(
          'approximate',
          `draw.io has no ${shape}, so it is written as its nearest shape, ${written.row.drawio} (first on "${n.id}").`,
          n.id,
          `approx shape ${shape}`
        );
      style = new StyleText(written.style);
      if (shape === 'arrowLeft') style.set('direction', 'west');
      if (shape === 'icon') {
        // draw.io's figure has its name under it, outside its box: the
        // figure takes the box above the name's row.
        const h = Math.max(1, box.h - ACTOR_LABEL_ROW);
        const w = h / 2;
        box = { x: box.x + (box.w - w) / 2, y: box.y, w, h };
      }
      if (shape === 'lifeline') {
        const header = this.geometry.nodes.find(b => b.id === n.id)?.h;
        if (header !== undefined) style.set('size', header);
      }
      if ((shape === 'initial' || shape === 'final') && !n.style?.fill)
        style.set('fillColor', this.theme.light.ink);
    }
    style.set('whiteSpace', 'wrap').set('html', '1');
    this.boxStyle(style, n.style, n.id);
    this.pictureColors(style, `node:${n.id}`, {
      fill: 'fillColor',
      stroke: 'strokeColor',
      text: 'fontColor',
    });
    this.nodeText(style, n.style, n.id);
    this.turnAndFlips(style, n.id);
    if (n.locked) style.set('locked', '1');
    this.vertex(
      n.id,
      this.label(label, n.id, n.labelRuns),
      style,
      parent,
      box,
      {
        ...(n.hidden ? { hidden: true } : {}),
        ...(n.link !== undefined ? { link: this.linkOf(n.link) } : {}),
      }
    );
    this.placed.set(n.id, { cell: n.id, box: this.boxOfNode(n) });
  }

  /** A node's label placement: alignment, the inset and the corners. */
  nodeText(style: StyleText, s: NodeStyle | undefined, id: string): void {
    if (!s) return;
    if (s.align && s.align !== 'center') style.set('align', s.align);
    if (s.valign && s.valign !== 'middle') style.set('verticalAlign', s.valign);
    // draw.io adds each side's key to `spacing`, which is 2 when it is
    // not written: so sides are written over a `spacing` of 0, and a side
    // the document leaves out is the theme's inset.
    const p = s.padding;
    if (typeof p === 'number') style.set('spacing', p);
    else if (p) {
      const inset = this.theme.node.padding;
      style.set('spacing', 0);
      style.set('spacingTop', p.t ?? inset);
      style.set('spacingRight', p.r ?? inset);
      style.set('spacingBottom', p.b ?? inset);
      style.set('spacingLeft', p.l ?? inset);
    }
    if (s.radius !== undefined) {
      if (style.has('rounded')) {
        style.set('absoluteArcSize', '1').set('arcSize', s.radius * 2);
      } else
        this.notes.dropped('the corner radius of a shape other than a box', id);
    }
  }

  /** A node with compartments, as draw.io's class and entity boxes are: a
   *  swimlane laid out as a stack, its title in the band and one row cell
   *  for each row, a line between compartments. */
  writeBox(
    n: DiagramNode,
    label: string,
    shape: string,
    box: Rect,
    parent: { cell: string; x: number; y: number }
  ): void {
    if (shape !== 'rect' && shape !== 'round')
      this.notes.add(
        'approximate',
        `A node with compartments is written as draw.io's class box, which is a box, so its ${shape} outline is not carried (first on "${n.id}").`,
        n.id,
        'approx compartments shape'
      );
    const c = this.theme.compartment;
    const lines = Math.max(1, label.split('\n').length);
    const start = Math.min(
      box.h,
      c.title.fontSize * c.title.lineHeight * lines + c.padY * 2
    );
    const comps = n.compartments ?? [];
    const rows = comps.reduce((k, list) => k + list.length, 0);
    const separators = Math.max(0, comps.length - 1);
    const rowH = Math.max(
      1,
      (box.h - start - separators * SEPARATOR) / Math.max(1, rows)
    );
    const style = new StyleText(
      `swimlane;fontStyle=1;align=center;verticalAlign=top;childLayout=stackLayout;horizontal=1;startSize=${num(start)};horizontalStack=0;resizeParent=1;resizeParentMax=0;resizeLast=0;collapsible=1;marginBottom=0;whiteSpace=wrap;html=1`
    );
    if (shape === 'round') style.set('rounded', '1');
    this.boxStyle(style, n.style, n.id);
    if (n.style?.fill !== undefined)
      this.paint(style, n.style.fill, 'swimlaneFillColor', 'fillOpacity', n.id);
    this.pictureColors(style, `node:${n.id}`, {
      fill: 'fillColor',
      stroke: 'strokeColor',
      text: 'fontColor',
    });
    if (style.has('fillColor') && !style.has('swimlaneFillColor'))
      this.pictureColors(style, `node:${n.id}`, { fill: 'swimlaneFillColor' });
    this.turnAndFlips(style, n.id);
    if (n.locked) style.set('locked', '1');
    const rowStyle = new StyleText(
      'text;strokeColor=none;fillColor=none;align=left;verticalAlign=middle;spacingLeft=4;spacingRight=4;overflow=hidden;rotatable=0;points=[[0,0.5],[1,0.5]];portConstraint=eastwest;whiteSpace=wrap;html=1'
    );
    if (n.style?.textColor !== undefined)
      this.paint(rowStyle, n.style.textColor, 'fontColor', 'textOpacity', n.id);
    this.pictureColors(rowStyle, `node:${n.id}`, { row: 'fontColor' });
    const lineStyle =
      'line;strokeWidth=1;fillColor=none;align=left;verticalAlign=middle;spacingTop=-1;spacingLeft=3;spacingRight=3;rotatable=0;labelPosition=right;points=[];portConstraint=eastwest;strokeColor=inherit;';
    this.vertex(
      n.id,
      this.label(label, n.id),
      style,
      parent,
      box,
      {
        ...(n.hidden ? { hidden: true } : {}),
        ...(n.link !== undefined ? { link: this.linkOf(n.link) } : {}),
      },
      indent => {
        const at = { cell: n.id, x: box.x, y: box.y };
        let y = box.y + start;
        comps.forEach((list, i) => {
          if (i > 0) {
            const id = this.mint(`${n.id}-line-${i}`, `${n.id}-line-${i}`);
            this.lines.push(
              `${indent}<mxCell id="${this.text(id, n.id)}" value="" style="${attr(lineStyle)}" vertex="1" parent="${this.text(n.id, n.id)}">`,
              `${indent}  <mxGeometry y="${num(y - box.y)}" width="${num(box.w)}" height="${SEPARATOR}" as="geometry" />`,
              `${indent}</mxCell>`
            );
            y += SEPARATOR;
          }
          list.forEach((row, j) => {
            const id = this.mint(
              `${n.id}-row-${i}-${j}`,
              `${n.id}-row-${i}-${j}`
            );
            // The reader keeps a tab at either end, which parts cells.
            const ends = row.replace(/^[ \r\n]+|[ \r\n]+$/g, '');
            if (row !== ends && !this.rowSpaced) {
              this.rowSpaced = true;
              this.notes.add(
                'not-reimported',
                `Spaces at the start or end of a row read back trimmed, as draw.io's class boxes are read (first on "${n.id}").`,
                n.id,
                'row spaces'
              );
            }
            this.vertex(
              id,
              this.label(row, n.id),
              rowStyle,
              at,
              { x: box.x, y, w: box.w, h: rowH },
              {},
              undefined,
              `${indent}`
            );
            y += rowH;
          });
        });
      }
    );
    this.placed.set(n.id, { cell: n.id, box });
  }

  /** The glyph of a node's icon, from the icons the document carries and
   *  those given. */
  glyph(name: string | undefined): IconGlyph | undefined {
    if (name === undefined || !this.icons) return undefined;
    try {
      if (!this.icons.has(name)) return undefined;
      const g = this.icons.get(name);
      return g && typeof g === 'object' && checkGlyph(g) ? g : undefined;
    } catch {
      return undefined;
    }
  }

  iconColor(n: DiagramNode): string {
    const c = n.style?.iconColor ?? n.style?.color;
    return c === undefined ? this.theme.light.ink : this.color(c, n.id).hex;
  }

  // Lines.

  writeEdges(): void {
    const paths = new Map(this.geometry.edges.map(p => [p.id, p]));
    for (const e of this.doc.edges) this.writeEdge(e, paths.get(e.id));
  }

  dropEdgeFields(e: DiagramEdge): void {
    if (e.name !== undefined) this.notes.dropped('display names', e.id);
    if (e.meta !== undefined) this.notes.dropped('host data (`meta`)', e.id);
    // A message's kind, its row and a loop's side are carried whole by the
    // heads, the dash and the route written, and give no warning.
    for (const port of [e.fromPort, e.toPort])
      if (port !== undefined && !SIDES.has(port))
        this.notes.approx(
          `A line's end at a shape's named point is written at the place it was drawn, without the name`,
          e.id
        );
  }

  writeEdge(e: DiagramEdge, path: EdgePath | undefined): void {
    this.dropEdgeFields(e);
    const message = e.variant === 'message';
    const style = new StyleText();
    const routing = routingFor(this.doc, e);
    if (routing === 'curved') style.set('curved', '1');
    else {
      const edgeStyle = writeRouting(routing);
      if (edgeStyle) style.set('edgeStyle', edgeStyle);
      if (routing === 'orthogonal') {
        if (this.theme.edge.cornerRadius > 0) style.set('rounded', '1');
        style.set('orthogonalLoop', '1').set('jettySize', 'auto');
      }
    }
    style.set('html', '1');
    const to: ArrowHead =
      e.toHead ??
      (message && (e.messageType ?? 'sync') !== 'sync' ? 'open' : 'solid');
    const from: ArrowHead = e.fromHead ?? 'none';
    this.head(style, 'end', to, e.id);
    if (from !== 'none') this.head(style, 'start', from, e.id);
    if (e.dash ?? (message && e.messageType === 'return')) {
      style.set('dashed', '1');
      if (e.dashStyle === 'dotted') style.set('dashPattern', DRAWIO_DOT);
    }
    // Jumps as the picture draws them: a curve or a message draws none.
    const jumps = e.style?.jumps ?? this.theme.edge.jumps;
    if (jumps !== 'none' && routing !== 'curved' && !message)
      style
        .set('jumpStyle', writeJump(jumps) ?? jumps)
        .set('jumpSize', num(this.theme.edge.jumpSize));
    this.edgeStyle(style, e.style, e.id);
    this.pictureColors(style, `edge:${e.id}`, {
      stroke: 'strokeColor',
      text: 'fontColor',
      back: 'labelBackgroundColor',
    });
    const points = path ? clean(path.points) : [];
    if (points.length >= 2) {
      this.fixEnd(style, 'exit', e.from, points[0] as Point);
      this.fixEnd(style, 'entry', e.to, points[points.length - 1] as Point);
    }
    if (e.locked) style.set('locked', '1');

    const indent = '        ';
    const id = this.text(e.id, e.id);
    const middle =
      e.label !== undefined && path?.label && points.length >= 2
        ? placeLabel(points, path.label, 'middle')
        : undefined;
    this.lines.push(
      `${indent}<mxCell id="${id}" value="${this.text(this.label(e.label ?? '', e.id, e.labelRuns), e.id)}" style="${attr(style.toString())}"${e.hidden ? ' visible="0"' : ''} edge="1" parent="${this.text(this.layer, e.id)}" source="${this.text(e.from, e.id)}" target="${this.text(e.to, e.id)}">`
    );
    const inner: string[] = [];
    const bends = points.slice(1, -1);
    if (bends.length > 0) {
      inner.push(`${indent}    <Array as="points">`);
      for (const p of bends)
        inner.push(
          `${indent}      <mxPoint x="${num(p.x)}" y="${num(p.y)}" />`
        );
      inner.push(`${indent}    </Array>`);
    }
    if (middle && (middle.dx || middle.dy))
      inner.push(`${indent}    <mxPoint${offset(middle)} as="offset" />`);
    const x = middle && middle.x !== 0 ? ` x="${num4(middle.x)}"` : '';
    if (inner.length === 0)
      this.lines.push(
        `${indent}  <mxGeometry${x} relative="1" as="geometry" />`
      );
    else
      this.lines.push(
        `${indent}  <mxGeometry${x} relative="1" as="geometry">`,
        ...inner,
        `${indent}  </mxGeometry>`
      );
    this.lines.push(`${indent}</mxCell>`);

    // The labels at the ends, as draw.io's label cells along the line.
    for (const [which, text, rect, runs] of [
      ['from', e.fromLabel, path?.fromLabel, e.fromLabelRuns],
      ['to', e.toLabel, path?.toLabel, e.toLabelRuns],
    ] as const) {
      if (text === undefined) continue;
      const place =
        rect && points.length >= 2
          ? placeLabel(points, rect, which)
          : { x: which === 'from' ? -0.8 : 0.8, dx: 0, dy: 0 };
      const cell = this.mint(`${e.id}-${which}`, `${e.id}-${which}`);
      const labelStyle = new StyleText(
        'edgeLabel;html=1;align=center;verticalAlign=middle;resizable=0;points=[]'
      );
      this.edgeText(labelStyle, e.style, e.id);
      this.pictureColors(labelStyle, `edge:${e.id}`, {
        text: 'fontColor',
        back: 'labelBackgroundColor',
      });
      this.lines.push(
        `${indent}<mxCell id="${this.text(cell, e.id)}" value="${this.text(this.label(text, e.id, runs), e.id)}" style="${attr(labelStyle.toString())}"${e.hidden ? ' visible="0"' : ''} vertex="1" connectable="0" parent="${id}">`,
        place.dx || place.dy
          ? `${indent}  <mxGeometry x="${num4(place.x)}" relative="1" as="geometry">`
          : `${indent}  <mxGeometry x="${num4(place.x)}" relative="1" as="geometry" />`,
        ...(place.dx || place.dy
          ? [
              `${indent}    <mxPoint${offset(place)} as="offset" />`,
              `${indent}  </mxGeometry>`,
            ]
          : []),
        `${indent}</mxCell>`
      );
    }
  }

  head(
    style: StyleText,
    end: 'start' | 'end',
    head: ArrowHead,
    id: string
  ): void {
    const w = writeHead(head);
    if (!w) return;
    style.set(`${end}Arrow`, w.drawio).set(`${end}Fill`, w.filled ? '1' : '0');
    if (w.fit !== 'exact')
      this.notes.add(
        'approximate',
        `draw.io has no ${head} arrowhead, so it is written as its nearest, ${w.drawio} (first on "${id}").`,
        id,
        `approx head ${head}`
      );
  }

  edgeText(style: StyleText, s: EdgeStyle | undefined, id: string): void {
    if (!s) return;
    this.paint(style, s.textColor, 'fontColor', 'textOpacity', id);
    if (s.labelFill !== undefined) {
      const { hex, opacity } = this.color(s.labelFill, id);
      style.set('labelBackgroundColor', hex);
      if (opacity !== undefined)
        this.notes.approx(
          "draw.io has no opacity for a label's ground, so a translucent one is written solid",
          id
        );
    }
    this.font(style, s, id);
  }

  edgeStyle(style: StyleText, s: EdgeStyle | undefined, id: string): void {
    if (!s) return;
    this.paint(style, s.color, 'strokeColor', 'strokeOpacity', id);
    if (s.strokeWidth !== undefined) style.set('strokeWidth', s.strokeWidth);
    if (s.opacity !== undefined && s.opacity < 1)
      style.set('opacity', Math.round(s.opacity * 100));
    this.edgeText(style, s, id);
  }

  /** Writes how node `id` is drawn turned and mirrored: draw.io's
   *  `rotation`, `flipH` and `flipV`, which it applies as the picture does,
   *  the mirror first. */
  turnAndFlips(style: StyleText, id: string): void {
    const box = this.nodeBox.get(id);
    if (box?.angle) style.set('rotation', box.angle);
    if (box?.flipX) style.set('flipH', '1');
    if (box?.flipY) style.set('flipV', '1');
  }

  /** Fixes a line's end where the picture draws it: on a side of the box
   *  of the node it ends at, as a fraction along that side, which draw.io
   *  draws on the shape's outline in the same direction from its middle.
   *  The fraction is read in the content's own frame, before turning and
   *  mirroring, as draw.io reads it. A line on a lifeline ends on its
   *  stem, inside its box. An end at a frame is left to draw.io. */
  fixEnd(
    style: StyleText,
    prefix: 'exit' | 'entry',
    id: string,
    p: Point
  ): void {
    const box = this.nodeBox.get(id);
    if (!box || box.w <= 0 || box.h <= 0) return;
    let q = p;
    if (box.angle) {
      // Into the box's own frame, before turning.
      const cx = box.x + box.w / 2;
      const cy = box.y + box.h / 2;
      const a = (-box.angle * Math.PI) / 180;
      const dx = p.x - cx;
      const dy = p.y - cy;
      q = {
        x: cx + dx * Math.cos(a) - dy * Math.sin(a),
        y: cy + dx * Math.sin(a) + dy * Math.cos(a),
      };
    }
    // And before mirroring.
    q = mirrorPoint(box, box, q);
    let fx = (q.x - box.x) / box.w;
    let fy = (q.y - box.y) / box.h;
    if (this.lifelines.has(id)) {
      style.set(`${prefix}X`, fraction(fx)).set(`${prefix}Y`, fraction(fy));
      style.set(`${prefix}Dx`, '0').set(`${prefix}Dy`, '0');
      style.set(`${prefix}Perimeter`, '0');
      return;
    }
    const near = 1 / Math.max(box.w, box.h);
    const onSide =
      Math.abs(fx) <= near ||
      Math.abs(fx - 1) <= near ||
      Math.abs(fy) <= near ||
      Math.abs(fy - 1) <= near;
    if (!onSide) {
      // Out from the middle through the end to the side of the box.
      const dx = fx - 0.5;
      const dy = fy - 0.5;
      if (Math.abs(dx) < 1e-9 && Math.abs(dy) < 1e-9) return;
      const t = Math.min(
        Math.abs(dx) > 1e-9 ? 0.5 / Math.abs(dx) : Number.POSITIVE_INFINITY,
        Math.abs(dy) > 1e-9 ? 0.5 / Math.abs(dy) : Number.POSITIVE_INFINITY
      );
      fx = 0.5 + dx * t;
      fy = 0.5 + dy * t;
    }
    // On the side exactly, as the reader takes a point on a side.
    const sides = [
      { d: Math.abs(fx), set: () => (fx = 0) },
      { d: Math.abs(fx - 1), set: () => (fx = 1) },
      { d: Math.abs(fy), set: () => (fy = 0) },
      { d: Math.abs(fy - 1), set: () => (fy = 1) },
    ];
    sides.reduce((a, b) => (b.d < a.d ? b : a)).set();
    style.set(`${prefix}X`, fraction(fx)).set(`${prefix}Y`, fraction(fy));
    style.set(`${prefix}Dx`, '0').set(`${prefix}Dy`, '0');
  }

  /** A link as draw.io holds it: a link to a page of the file being
   *  written is draw.io's link to that page. */
  linkOf(link: string): string {
    const page = readPageLink(link);
    return page !== undefined && this.linkPages?.has(page)
      ? `${DRAWIO_PAGE_LINK}${page}`
      : link;
  }

  /** The page, as the lines of its `<diagram>`. */
  diagram(id: string, name: string): string[] {
    const bg = this.doc.background ?? (this.page as Color | undefined);
    const background =
      bg === undefined
        ? ''
        : ` background="${this.color(bg, this.doc.background ? 'background' : undefined).hex}"`;
    return [
      `  <diagram id="${attr(id)}" name="${attr(name)}">`,
      `    <mxGraphModel grid="1" gridSize="10" guides="1" tooltips="1" connect="1" arrows="1" fold="1" page="0" pageScale="1" math="0" shadow="0"${background}>`,
      '      <root>',
      `        <mxCell id="${attr(this.root)}" />`,
      `        <mxCell id="${attr(this.layer)}" parent="${attr(this.root)}" />`,
      ...this.lines,
      '      </root>',
      '    </mxGraphModel>',
      '  </diagram>',
    ];
  }
}

/** How draw.io writes a link to another page of its file, before the
 *  page's id. */
const DRAWIO_PAGE_LINK = 'data:page/id,';

/** The lines of a whole file around its pages' lines. */
function fileOf(pages: readonly string[][]): string {
  return ['<mxfile host="Drawsmith">', ...pages.flat(), '</mxfile>', ''].join(
    '\n'
  );
}

/** How a line is drawn when it does not say, as `routingOf` has it:
 *  curved where a mind map draws it, orthogonal anywhere else. */
function routingFor(doc: DiagramDoc, edge: DiagramEdge): Routing {
  if (edge.routing) return edge.routing;
  const region = regionOf(doc, edge.id);
  const radial = region
    ? region.layout?.name === 'radial'
    : doc.layout === 'radial' || (!doc.layout && doc.kind === 'mindmap');
  return radial ? 'curved' : 'orthogonal';
}

/** The colours the picture draws one element in. */
interface DrawnColors {
  fill?: string;
  stroke?: string;
  text?: string;
  /** A line label's backing. */
  back?: string;
  /** A compartment row's text. */
  row?: string;
}

/** The opacity key draw.io pairs with each colour key. */
const OPACITY_KEYS: Readonly<Record<string, string>> = {
  fillColor: 'fillOpacity',
  strokeColor: 'strokeOpacity',
  fontColor: 'textOpacity',
};

/** The piece a scene element is drawn as, if it says. */
function piece(el: SceneElement): unknown {
  return (el as unknown as Record<string, unknown>)['data-drawsmith-piece'];
}

/** Every element under `els`, depth first. */
function flat(els: readonly SceneElement[]): SceneElement[] {
  const out: SceneElement[] = [];
  for (const el of els) {
    out.push(el);
    const kids = (el as { children?: readonly SceneElement[] }).children;
    if (kids) out.push(...flat(kids));
  }
  return out;
}

/** draw.io's `gradientDirection` for the side a fill fades to. */
const GRADIENT_WAYS: Readonly<Record<GradientDirection, string>> = {
  bottom: 'south',
  right: 'east',
  top: 'north',
  left: 'west',
};

/**
 * The colours a scene draws each element in, in the theme's light colours
 * as hex, and the page's ground: what `themeColors` writes for what the
 * document leaves to the theme. A colour the scene gives as a theme
 * variable is looked up in the theme; one that is not a hex colour after
 * that is left out.
 */
function pictureColors(
  scene: Scene,
  theme: Theme
): { colors: Map<string, DrawnColors>; page?: string } {
  const vars = new Map(themeVariables(theme, 'light'));
  const hex = (v: unknown): string | undefined => {
    if (typeof v !== 'string') return undefined;
    // A gradient's paint names its first colour after it.
    let value = v.replace(/^url\([^)]*\)\s*/, '').trim();
    for (let i = 0; i < 4; i++) {
      const m = /^var\((--[a-z0-9-]+)(?:,\s*([^)]+))?\)$/i.exec(value);
      if (!m) break;
      value = (vars.get(m[1] as string) ?? m[2] ?? '').trim();
    }
    return /^#[0-9a-f]{3,8}$/i.test(value) ? value : undefined;
  };
  const colors = new Map<string, DrawnColors>();
  const at = (key: string): DrawnColors => {
    const known = colors.get(key);
    if (known) return known;
    const made: DrawnColors = {};
    colors.set(key, made);
    return made;
  };
  let page: string | undefined;
  for (const item of scene.items) {
    const els = flat(item.elements ?? []);
    const path = els.find(e => e.type === 'path') as
      | { fill?: string; stroke?: string }
      | undefined;
    const text = els.find(e => e.type === 'text') as
      | { fill?: string }
      | undefined;
    if (item.kind === 'background') page = hex(path?.fill);
    else if (item.kind === 'node' && item.id !== undefined) {
      const c = at(`node:${item.id}`);
      const outline = (els.find(e => piece(e) === 'outline') ?? path) as
        | { fill?: string; stroke?: string }
        | undefined;
      c.fill ??= hex(outline?.fill);
      c.stroke ??= hex(outline?.stroke);
      c.text ??= hex(text?.fill);
      const row = els.filter(e => e.type === 'text').at(-1) as
        | { fill?: string }
        | undefined;
      c.row ??= hex(row?.fill);
    } else if (item.kind === 'group' && item.id !== undefined) {
      const c = at(`frame:${item.id}`);
      if (item.part === 'frame') {
        c.fill ??= hex(path?.fill);
        c.stroke ??= hex(path?.stroke);
      } else c.text ??= hex(text?.fill);
    } else if (item.kind === 'edge' && item.id !== undefined) {
      const c = at(`edge:${item.id}`);
      if (item.part === 'edge') {
        const line = els.find(e => piece(e) === 'line') as
          | { stroke?: string }
          | undefined;
        c.stroke ??= hex(line?.stroke ?? path?.fill);
      } else {
        c.back ??= hex(path?.fill);
        c.text ??= hex(text?.fill);
      }
    }
  }
  return page === undefined ? { colors } : { colors, page };
}

const SIDES: ReadonlySet<string> = new Set(['top', 'right', 'bottom', 'left']);

/** A number to four places, as label places along a line are written. */
function num4(n: number): string {
  const r = Math.round(n * 10_000) / 10_000;
  return r === 0 ? '0' : String(r);
}

function offset(p: { dx: number; dy: number }): string {
  return `${p.dx ? ` x="${num(p.dx)}"` : ''}${p.dy ? ` y="${num(p.dy)}"` : ''}`;
}

/** A line's points with each point that repeats the one before it taken
 *  out. */
function clean(points: readonly Point[]): Point[] {
  const out: Point[] = [];
  for (const p of points) {
    const last = out[out.length - 1];
    if (!last || Math.abs(last.x - p.x) > 1e-6 || Math.abs(last.y - p.y) > 1e-6)
      out.push(p);
  }
  return out;
}

/**
 * Where draw.io is to draw a label of a line: its place along the line,
 * from -1 at the start to 1 at the end (within the third the reader reads
 * as the label's end, or the middle third for the middle label), and how
 * far the label's centre lies from that point.
 */
export function placeLabel(
  points: readonly Point[],
  rect: Rect,
  which: 'from' | 'middle' | 'to'
): { x: number; dx: number; dy: number } {
  const centre = { x: rect.x + rect.w / 2, y: rect.y + rect.h / 2 };
  const lengths: number[] = [0];
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1] as Point;
    const b = points[i] as Point;
    lengths.push((lengths[i - 1] as number) + Math.hypot(b.x - a.x, b.y - a.y));
  }
  const total = lengths[lengths.length - 1] as number;
  // The nearest point of the line to the label's centre.
  let best = { d: Number.POSITIVE_INFINITY, at: 0 };
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1] as Point;
    const b = points[i] as Point;
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    const t =
      len === 0
        ? 0
        : Math.max(
            0,
            Math.min(
              1,
              ((centre.x - a.x) * (b.x - a.x) +
                (centre.y - a.y) * (b.y - a.y)) /
                (len * len)
            )
          );
    const px = a.x + (b.x - a.x) * t;
    const py = a.y + (b.y - a.y) * t;
    const d = Math.hypot(centre.x - px, centre.y - py);
    if (d < best.d) best = { d, at: (lengths[i - 1] as number) + len * t };
  }
  let x = total > 0 ? (best.at / total) * 2 - 1 : 0;
  const third = 0.34;
  if (which === 'from') x = Math.min(x, -third);
  else if (which === 'to') x = Math.max(x, third);
  else x = Math.max(-0.33, Math.min(0.33, x));
  x = Math.round(x * 10_000) / 10_000;
  const p = pointAt(points, lengths, ((x + 1) / 2) * total);
  return {
    x,
    dx: Math.round((centre.x - p.x) * 100) / 100,
    dy: Math.round((centre.y - p.y) * 100) / 100,
  };
}

/** The point `at` units along the line. */
function pointAt(
  points: readonly Point[],
  lengths: readonly number[],
  at: number
): Point {
  for (let i = 1; i < points.length; i++) {
    const end = lengths[i] as number;
    if (at <= end || i === points.length - 1) {
      const start = lengths[i - 1] as number;
      const a = points[i - 1] as Point;
      const b = points[i] as Point;
      const t =
        end > start
          ? Math.max(0, Math.min(1, (at - start) / (end - start)))
          : 0;
      return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
    }
  }
  return points[0] ?? { x: 0, y: 0 };
}

/** Path data that is commands and numbers only. */
const PATH_DATA = /^[MmLlHhVvCcSsQqTtAaZz0-9eE.,+\-\s]{1,32768}$/;
const HEX = /^#[0-9a-fA-F]{3}([0-9a-fA-F]{3})?$/;

/** Whether a glyph is plain path data in a view box, as drawing takes. */
function checkGlyph(g: IconGlyph): boolean {
  const vb = g.viewBox;
  return (
    Array.isArray(vb) &&
    vb.length === 4 &&
    vb.every(v => Number.isFinite(v)) &&
    (vb[2] as number) > 0 &&
    (vb[3] as number) > 0 &&
    Array.isArray(g.paths) &&
    g.paths.length > 0 &&
    g.paths.length <= 64 &&
    g.paths.every(
      p =>
        p &&
        typeof p.d === 'string' &&
        PATH_DATA.test(p.d) &&
        (p.paint === 'fill' || p.paint === 'stroke')
    )
  );
}

/** A glyph as a small SVG document, each path in its own colour or the
 *  node's icon colour. */
function glyphSvg(g: IconGlyph, color: string): string {
  const [x, y, w, h] = g.viewBox;
  const side = Math.max(w, h);
  const paths = g.paths.map(p => {
    const c =
      typeof p.color === 'string' && HEX.test(p.color) ? p.color : color;
    return p.paint === 'fill'
      ? `<path d="${p.d}" fill="${c}"${p.fillRule === 'evenodd' ? ' fill-rule="evenodd"' : ''}/>`
      : `<path d="${p.d}" fill="none" stroke="${c}" stroke-width="${num(p.strokeWidth ?? side / 12)}" stroke-linecap="round" stroke-linejoin="round"/>`;
  });
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${num(x)} ${num(y)} ${num(w)} ${num(h)}">${paths.join('')}</svg>`;
}

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

/** ASCII text as base64, written here so every runtime gives the same. */
function base64(text: string): string {
  let out = '';
  for (let i = 0; i < text.length; i += 3) {
    const a = text.charCodeAt(i) & 0xff;
    const b = i + 1 < text.length ? text.charCodeAt(i + 1) & 0xff : undefined;
    const c = i + 2 < text.length ? text.charCodeAt(i + 2) & 0xff : undefined;
    const n = (a << 16) | ((b ?? 0) << 8) | (c ?? 0);
    out += B64[(n >> 18) & 63];
    out += B64[(n >> 12) & 63];
    out += b === undefined ? '=' : B64[(n >> 6) & 63];
    out += c === undefined ? '=' : B64[n & 63];
  }
  return out;
}

/** The fields of a document draw.io has no place for. Its kind,
 *  direction and layout rule, and a group's rule, only say how it is laid
 *  out, which the places written carry whole, so they give no warning. */
function dropDocFields(doc: DiagramDoc, notes: WriteNotes): void {
  if (doc.meta !== undefined) notes.dropped('host data (`meta`)');
}

/** An empty page, for a document with nothing to write or one that could
 *  not be written. */
function emptyDiagram(id: string, name: string): string[] {
  return [
    `  <diagram id="${attr(id)}" name="${attr(name)}">`,
    '    <mxGraphModel grid="1" gridSize="10" guides="1" tooltips="1" connect="1" arrows="1" fold="1" page="0" pageScale="1" math="0" shadow="0">',
    '      <root>',
    '        <mxCell id="0" />',
    '        <mxCell id="1" parent="0" />',
    '      </root>',
    '    </mxGraphModel>',
    '  </diagram>',
  ];
}

/** The options of `toDrawio` that laying out reads. */
function drawingOf(options: ToDrawioOptions): ToDrawioOptions {
  const out: ToDrawioOptions = {};
  for (const key of [
    'theme',
    'fontSet',
    'icons',
    'shapes',
    'layouts',
    'defaultLayout',
    'nodeSize',
    'stackLeavesOver',
    'measurer',
  ] as const)
    if (options[key] !== undefined)
      (out as Record<string, unknown>)[key] = options[key];
  return out;
}

/** True for a file of pages rather than a document: a `pages` list and
 *  no `nodes`, as `isDiagramFile` tells them apart. */
function isFile(input: unknown): input is DiagramFile {
  return (
    typeof input === 'object' &&
    input !== null &&
    Array.isArray((input as { pages?: unknown }).pages) &&
    !Object.hasOwn(input, 'nodes')
  );
}

/**
 * Writes a document as a draw.io file, which draw.io and diagrams.net
 * open as it is: one page of uncompressed XML. Given a file of pages, it
 * writes one draw.io page for each, in order, each as a document is
 * written.
 *
 * - The document is measured and laid out as a picture of it is (a node
 *   with no place is placed first), and every node, frame and line is
 *   written where that picture draws it, with the bends of each line and
 *   where its labels sit.
 * - Shapes, arrowheads and routing are written from the tables
 *   `fromDrawio` reads by, so what it understands comes back as it went:
 *   `fromDrawio(toDrawio(doc).text)` gives the document back, placed, but
 *   for what a warning names.
 * - Frames and groups are draw.io containers with their members inside
 *   them. A stack or a region is written as it is laid out, its rule left
 *   out. A node with compartments is draw.io's class box.
 * - What draw.io cannot say is left out or written as the nearest thing it
 *   has, with one warning naming the element, never silently. A host's
 *   shape is written as its stand-in from `options.shapes`.
 * - A file's page is written as `<diagram>` with the page's id and name
 *   (an unnamed page is `Page-<n>`, by its place), and a node's link to
 *   another page, `#page=<id>`, as draw.io's link to that page, so
 *   `fromDrawioFile` reads the file back with its links. Each warning
 *   about a page carries the page's id as `page`.
 * - It never throws or rejects. A document it cannot read gives an empty
 *   page and an `internal-error` warning.
 * - The same input always gives the same text. The file never says which
 *   notation the document was read from.
 */
export async function toDrawio(
  input: DiagramDoc | DiagramFile,
  options: ToDrawioOptions = {}
): Promise<ToDrawioResult> {
  if (isFile(input)) return writeFile(input, options);
  const notes = new WriteNotes();
  const page = await writeDiagram(input, options, notes, 'drawsmith', 'Page-1');
  return { text: fileOf([page]), warnings: notes.list };
}

/** Every page of a file, each with its own warnings, carrying the page. */
async function writeFile(
  file: DiagramFile,
  options: ToDrawioOptions
): Promise<ToDrawioResult> {
  const warnings: DrawioWriteWarning[] = [];
  const pages: string[][] = [];
  const ids = new Set(file.pages.map(p => p?.id));
  for (let i = 0; i < file.pages.length; i++) {
    const page = file.pages[i];
    const notes = new WriteNotes();
    const id = typeof page?.id === 'string' ? page.id : `page:${i + 1}`;
    const name =
      typeof page?.name === 'string' && page.name !== ''
        ? page.name
        : `Page-${i + 1}`;
    pages.push(await writeDiagram(page?.doc, options, notes, id, name, ids));
    for (const w of notes.list) warnings.push({ ...w, page: id });
  }
  if (pages.length === 0) {
    const notes = new WriteNotes();
    notes.add('internal-error', 'The writer failed: the file has no pages.');
    return {
      text: fileOf([emptyDiagram('drawsmith', 'Page-1')]),
      warnings: notes.list,
    };
  }
  return { text: fileOf(pages), warnings };
}

/** One document as the lines of a `<diagram>`. Never throws. */
async function writeDiagram(
  doc: DiagramDoc | undefined,
  options: ToDrawioOptions,
  notes: WriteNotes,
  id: string,
  name: string,
  linkPages?: ReadonlySet<string>
): Promise<string[]> {
  const failed = (why: string): string[] => {
    notes.add('internal-error', `The writer failed: ${why}`);
    return emptyDiagram(id, name);
  };
  if (typeof doc !== 'object' || doc === null || Array.isArray(doc))
    return failed('what was given is not a document.');
  try {
    const prepared = await prepareRender(doc, drawingOf(options));
    if (prepared.status === 'empty') return emptyDiagram(id, name);
    if (prepared.status !== 'ok')
      return failed(
        prepared.status === 'error'
          ? prepared.message
          : 'the document could not be read.'
      );
    dropDocFields(prepared.doc, notes);
    const w = new Writer(
      prepared.doc,
      prepared.geometry,
      options.theme ?? DEFAULT_THEME,
      options,
      notes,
      options.themeColors === false ? undefined : prepared.scene
    );
    w.linkPages = linkPages;
    w.writeGroups();
    w.writeNodes();
    w.writeEdges();
    return w.diagram(id, name);
  } catch (error) {
    return failed(error instanceof Error ? error.message : String(error));
  }
}
