import {
  normalAngle,
  type Rotated,
  rotatedBounds,
  rotatedCorners,
  toOwn,
  toPage,
} from '../../geometry/angle';
import { mirrorRect } from '../../geometry/flip';
import { boundsOf, holds } from '../../geometry/rect';
import type { EdgePath, Geometry, Rect } from '../../geometry/types';
import type { Kind } from '../../kinds/kind';
import { backdropIds } from '../../model/backdrop';
import { isActivationBar } from '../../model/bar';
import { laidOutAs, layoutOf } from '../../model/layout-of';
import { type Region, regionsOf, soleRegion } from '../../model/region';
import { innerDoc, kindOfRule } from '../../model/region-doc';
import { routingOf } from '../../model/routing-of';
import { docTree, treeDepths } from '../../model/tree-doc';
import type {
  ArrowHead,
  Color,
  DashStyle,
  DiagramDoc,
  DiagramEdge,
  DiagramGroup,
  DiagramNode,
  GroupStyle,
  Id,
  NodeStyle,
  Point,
  Routing,
} from '../../model/types';
import type { DefaultLayout } from '../../parts/layouts';
import { registryOf } from '../../shapes/given';
import { headScale, headsOf } from '../../shapes/heads';
import { mirroredShape } from '../../shapes/mirror';
import { insideOutline, type OutlinePolygon } from '../../shapes/outline';
import { placedOutline, placedPath } from '../../shapes/placed';
import type { ShapeRegistry } from '../../shapes/registry';
import type { ShapeDefinition } from '../../shapes/types';
import { withCorners } from '../../shapes/with-corners';
import { alphaOf, isHexColor } from '../../theme/color';
import {
  DEFAULT_THEME,
  type FixedInk,
  inkOnFill,
  type Theme,
} from '../../theme/theme';
import { fmt, fmtPoint, round2 } from '../format';
import { writePath } from '../glyph-path';
import { contentBox, fitsOutline, nodePadding } from '../measure/fit';
import { firstFamily, isFontKey, quotedFamily } from '../measure/fonts';
import {
  type EdgeText,
  type GroupText,
  iconBlock,
  type Measured,
  type NodeIcon,
  type NodeText,
} from '../measure/measure';
import { type BlockRun, joinedText } from '../measure/rich';
import {
  lineBaseline,
  type TextBlock,
  type TextFont,
} from '../measure/text-block';
import { shapeElements } from '../shapes/elements';
import { beneathEdges, visibility } from '../visibility';
import { headInset, headPaths } from './arrows';
import {
  BACKGROUND,
  type ColorResolver,
  colors,
  EDGE,
  INK,
  MUTED,
} from './colors';
import {
  along,
  cleanPoints,
  edgePathData,
  edgePathLength,
  endDirections,
  insetEnds,
  midpoint,
} from './edge-path';
import { type Blend, blendAt, blendOf, type StopSpec } from './gradient';
import { jumpsWanted, type LineJumps, lineJumps } from './jumps';
import { headerDepth, type Rail, railsOf } from './rails';
import { rectPath } from './rect';
import { castShadows, sceneShadow, shadowReach } from './shadow';
import { taperedPath } from './taper';
import { applySceneTransform, type SceneTransform } from './transform';
import type {
  Scene,
  SceneElement,
  SceneItem,
  SceneShadow,
  SceneText,
  SceneTextDecoration,
  SceneTextRun,
} from './types';

/** What the scene reads besides the document, its sizes and its geometry. */
export interface BuildSceneOptions {
  /** The shapes the document is drawn with: the same registry or list it
   *  was measured with (see `MeasureOptions.shapes`). */
  shapes: ShapeRegistry | readonly ShapeDefinition[];
  /** Absent: the default theme. Use the theme it was measured with. */
  theme?: Theme;
  /** The host's own drawing, applied to everything built: see
   *  `SceneTransform`. */
  transformScene?: SceneTransform;
  /** The layout of a document that names none; see
   *  `DrawingOptions.defaultLayout`. Give every step the same. */
  defaultLayout?: DefaultLayout | undefined;
  /** The host's own kinds; see `DrawingOptions.kinds`. Give every step
   *  the same. */
  kinds?: readonly Kind[] | undefined;
}

const KIND_TITLES: Record<string, string> = {
  flowchart: 'Flowchart',
  sequence: 'Sequence diagram',
  class: 'Class diagram',
  er: 'Entity relationship diagram',
  state: 'State diagram',
  mindmap: 'Mind map',
  org: 'Organisation chart',
  network: 'Network diagram',
  free: 'Diagram',
};

/** The kind a picture is named by: its document's, or the kind of the
 *  one region it holds, so a mind map on a canvas of its own is still
 *  named a mind map. */
function titleKind(doc: DiagramDoc): string {
  const sole = soleRegion(doc)?.rule;
  return sole ? kindOfRule(sole) : (doc.kind ?? 'free');
}

interface Extent {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

function grow(e: Extent, r: Rect): void {
  if (![r.x, r.y, r.w, r.h].every(Number.isFinite)) return;
  e.x0 = Math.min(e.x0, r.x);
  e.y0 = Math.min(e.y0, r.y);
  e.x1 = Math.max(e.x1, r.x + r.w);
  e.y1 = Math.max(e.y1, r.y + r.h);
}

/** `text-anchor` for a label pinned to a physical side. `start` and `end`
 *  are logical, so right-to-left text swaps them. */
function anchorFor(
  align: 'left' | 'center' | 'right',
  rtl: boolean
): SceneText['textAnchor'] {
  if (align === 'center') return 'middle';
  return (align === 'left') !== rtl ? 'start' : 'end';
}

interface Ctx {
  doc: DiagramDoc;
  theme: Theme;
  shapes: ShapeRegistry;
  node: ColorResolver;
  edge: ColorResolver;
  frame: ColorResolver;
  fonts: Theme['fonts'];
  /** What text and arrowheads may lie on, in paint order: frames,
   *  backdrops and sequence bands. */
  surfaces: Surface[];
  /** The ink for text on a backing mixed over a translucent backdrop, by
   *  the backing as written. */
  mixedInk: Map<string, string>;
  background: string;
  extent: Extent;
  /** Every node by id, the first holder of an id winning. */
  nodes: ReadonlyMap<Id, DiagramNode>;
  /** Radial documents and regions: the colour of each node's first-level
   *  branch. */
  branch: ReadonlyMap<Id, Color>;
  /** In a document with regions, the lines drawn in a mind map's colours:
   *  those of its radial regions, and the canvas's own when it is drawn
   *  round its root. Undefined in a document with no region, where every
   *  line of a radial document is. */
  branchLines: ReadonlySet<Id> | undefined;
  /** Radial documents and regions: each node's depth in its tree, and the
   *  lines that are branches of a tree, which the theme may draw tapered;
   *  in a document with regions, also the nodes of its mind maps. */
  mind:
    | {
        depth: ReadonlyMap<Id, number>;
        lines: ReadonlySet<Id>;
        nodes?: ReadonlySet<Id>;
      }
    | undefined;
  /** Each node's parent in its tree, when some node is folded. */
  parents: ReadonlyMap<Id, Id> | undefined;
  /** The drawn boxes of the nodes. */
  boxes: ReadonlyMap<Id, Rect>;
}

/** The colours mind map branches take in turn, after the default. */
const BRANCH_COLORS: readonly Color[] = [
  'indigo',
  'amber',
  'rose',
  'emerald',
  'violet',
  'sky',
  'teal',
];

/**
 * For a radial document (a mind map), the colour of each node that has
 * none of its own: the colour of its first-level branch, so each branch
 * reads as one, as mind maps are drawn. A branch takes its first-level
 * node's own colour if it has one, else the colour of `BRANCH_COLORS` at
 * its turn among the first-level branches, which a branch coloured by
 * hand still takes, so the other branches keep their colours. A
 * node's parent is the start of the first flow edge into it; the root,
 * and nodes no branch reaches, keep the theme's colour. In a document
 * with regions each mind map is coloured on its own, as if it were the
 * whole document.
 */
function branchColors(
  doc: DiagramDoc,
  kinds: Kinds
): {
  colors: Map<Id, Color>;
  lines: Set<Id> | undefined;
} {
  const plan = regionsOf(doc);
  if (plan.regions.length === 0)
    return {
      colors: branchesIn(doc, branching(kinds, doc.kind)),
      lines: undefined,
    };
  const colors = new Map<Id, Color>();
  const lines = new Set<Id>();
  for (const r of mapsOf(doc, kinds)) {
    for (const [id, c] of lookOf(doc, r, kinds).colors) colors.set(id, c);
    for (const e of r.lines) lines.add(e.id);
  }
  return { colors, lines };
}

/** The host's kinds, as the scene is given them. */
type Kinds = readonly Kind[] | undefined;

/** Whether the host's kind named `name` says its lines are drawn as
 *  branches (`Kind.lines`). */
function branching(kinds: Kinds, name: string | undefined): boolean {
  return (
    name?.startsWith('custom:') === true &&
    kinds?.some(k => k?.name === name && k.lines === 'branches') === true
  );
}

/** A mind map region's branch colours and tree, as `branchesIn` and
 *  `mindIn` read them from its own document. */
interface Look {
  parts: readonly unknown[];
  colors: Map<Id, Color>;
  mind: Ctx['mind'];
}

/** The last look of each region, by its group, which a document changed
 *  elsewhere keeps as the same object: a free node moved beside forty
 *  mind maps reads none of their trees again. */
const LOOKS = new WeakMap<DiagramGroup, Look>();

/** The look of the region `r` of `doc`, or of the canvas. */
function lookOf(doc: DiagramDoc, r: Region, kinds: Kinds): Look {
  const said = branching(kinds, r.group ? r.rule : doc.kind);
  const read = (): Look => {
    const inner = innerDoc(doc, r.group?.id ?? null) as DiagramDoc;
    return {
      parts: [],
      colors: branchesIn(inner, said),
      mind: mindIn(inner, said),
    };
  };
  const g = r.group;
  if (!g) return read();
  const parts: unknown[] = [
    said,
    doc.direction,
    ...r.nodes,
    ...r.lines,
    ...r.children.map(c => c.group),
  ];
  const had = LOOKS.get(g);
  if (
    had &&
    had.parts.length === parts.length &&
    had.parts.every((x, i) => x === parts[i])
  )
    return had;
  const made = { ...read(), parts };
  LOOKS.set(g, made);
  return made;
}

/** The regions of `doc` a mind map's look is drawn in: those whose rule
 *  is `radial` or a kind that draws its lines as branches, and the
 *  canvas when it is drawn round its root or is of such a kind. */
function mapsOf(doc: DiagramDoc, kinds: Kinds) {
  const plan = regionsOf(doc);
  return [plan.root, ...plan.regions].filter(r =>
    r.group
      ? r.rule === 'radial' || branching(kinds, r.rule)
      : doc.kind === 'mindmap' ||
        layoutOf(doc) === 'radial' ||
        branching(kinds, doc.kind)
  );
}

/** `said`: the document is a unit of a kind that draws its lines as
 *  branches, whatever lays it out. */
function branchesIn(doc: DiagramDoc, said: boolean): Map<Id, Color> {
  const out = new Map<Id, Color>();
  if (!said && doc.kind !== 'mindmap' && layoutOf(doc) !== 'radial') return out;
  const parent = new Map<Id, Id>();
  for (const e of doc.edges)
    if (e.variant !== 'message' && e.from !== e.to && !parent.has(e.to))
      parent.set(e.to, e.from);
  const own = new Map(doc.nodes.map(n => [n.id, n.style?.color]));
  /* Each node's first-level node, found by walking up and remembered for
     every node on the way; null for roots and for cycles with no root. */
  const branchOf = new Map<Id, Id | null>();
  const find = (id: Id): Id | null => {
    const chain: Id[] = [];
    const seen = new Set<Id>();
    let at: Id | undefined = id;
    let found: Id | null = null;
    while (at !== undefined && !seen.has(at)) {
      const known = branchOf.get(at);
      if (known !== undefined) {
        found = known;
        break;
      }
      seen.add(at);
      chain.push(at);
      const up: Id | undefined = parent.get(at);
      if (up !== undefined && !parent.has(up)) found = at;
      at = found === null ? up : undefined;
    }
    for (const c of chain) branchOf.set(c, found);
    return found;
  };
  const colorOf = new Map<Id, Color>();
  let next = 0;
  for (const n of doc.nodes) {
    const b = find(n.id);
    if (b === null) continue;
    let c = colorOf.get(b);
    if (c === undefined) {
      // Every branch takes its turn, coloured by hand or not, so giving
      // one branch a colour of its own never moves the others'.
      const turn = next++;
      c = own.get(b) ?? (BRANCH_COLORS[turn % BRANCH_COLORS.length] as Color);
      colorOf.set(b, c);
    }
    out.set(n.id, c);
  }
  return out;
}

/** What the scene reads of a mind map's tree; undefined for any other
 *  document. In a document with regions, each radial region's tree, and
 *  the canvas's when it is laid out round its root. */
function mindDrawing(doc: DiagramDoc, kinds: Kinds): Ctx['mind'] {
  const plan = regionsOf(doc);
  if (plan.regions.length === 0) return mindIn(doc, branching(kinds, doc.kind));
  const depth = new Map<Id, number>();
  const lines = new Set<Id>();
  const nodes = new Set<Id>();
  let any = false;
  for (const r of [plan.root, ...plan.regions]) {
    if (r.group && r.rule !== 'radial' && !branching(kinds, r.rule)) continue;
    const one = lookOf(doc, r, kinds).mind;
    if (!one) continue;
    any = true;
    const held = new Set(r.children.map(c => c.group?.id));
    for (const [id, d] of one.depth)
      if (!held.has(id)) {
        depth.set(id, d);
        nodes.add(id);
      }
    for (const id of one.lines) lines.add(id);
  }
  return any ? { depth, lines, nodes } : undefined;
}

function mindIn(doc: DiagramDoc, said: boolean): Ctx['mind'] {
  if (!said && layoutOf(doc) !== 'radial') return undefined;
  const tree = docTree(doc);
  const lines = new Set<Id>();
  for (const e of tree.line.values()) lines.add(e.id);
  return { depth: treeDepths(tree), lines };
}

/** The font stack text is drawn with: a key's variable, or the host's
 *  family list as written, when a face measured it. A key no face measured
 *  is drawn in the default font, as it was measured; a host family no face
 *  measured is drawn first, with the default font after it, so a reader
 *  without it sees the face that measured it. Absent for the default. */
function fontFamily(font: TextFont): string | undefined {
  const family = font.family;
  if (family === undefined || family === 'sans') return undefined;
  if (isFontKey(family))
    return font.unmeasured ? undefined : `var(--drawsmith-font-${family})`;
  if (!font.unmeasured) return family;
  return `${quotedFamily(firstFamily(family))}, var(--drawsmith-font)`;
}

/** What an edge's label lines carry for a mark's `textColor`. */
const LABEL: Partial<SceneText> = { 'data-drawsmith-piece': 'caption' };

/** An element's own label as its style draws it beyond its font: the
 *  colours its runs name are resolved as its text colour is, and its own
 *  lines are drawn under or through the words. */
interface LabelLook {
  colors: ColorResolver;
  underline?: boolean | undefined;
  strikethrough?: boolean | undefined;
}

/** The lines a look draws, as SVG names them. */
function decoration(
  underline: boolean | undefined,
  strikethrough: boolean | undefined
): SceneTextDecoration | undefined {
  return underline
    ? strikethrough
      ? 'underline line-through'
      : 'underline'
    : strikethrough
      ? 'line-through'
      : undefined;
}

/** A line's runs as the scene draws them: each field only where it
 *  differs from the line. Undefined when no run looks other than the
 *  line, which then draws in one look. */
function sceneRuns(
  runs: readonly BlockRun[],
  font: TextFont,
  look: LabelLook
): SceneTextRun[] | undefined {
  const own = decoration(look.underline, look.strikethrough);
  let differs = false;
  const out = runs.map(r => {
    const run: SceneTextRun = { text: joinedText(r) };
    const l = r.look;
    if (l?.textColor !== undefined) run.fill = look.colors.solid(l.textColor);
    const family = fontFamily(r.font);
    if (family !== fontFamily(font))
      run.fontFamily = family ?? 'var(--drawsmith-font)';
    if (r.font.size !== font.size) run.fontSize = r.font.size;
    if (r.font.weight !== font.weight) run.fontWeight = r.font.weight;
    if (!r.font.italic !== !font.italic)
      run.fontStyle = r.font.italic ? 'italic' : 'normal';
    const lines = decoration(
      l?.underline ?? look.underline,
      l?.strikethrough ?? look.strikethrough
    );
    if (lines) run.textDecoration = lines;
    if (l?.link !== undefined) run.href = l.link;
    if (Object.keys(run).length > 1 || lines !== own || r.join) differs = true;
    return run;
  });
  if (!differs) return undefined;
  // Neighbours that come out the same are one run.
  const merged: SceneTextRun[] = [];
  for (const run of out) {
    const last = merged[merged.length - 1];
    if (last && sameRunLook(last, run)) last.text += run.text;
    else merged.push(run);
  }
  return merged;
}

/** Whether two scene runs are drawn alike but for their text. */
function sameRunLook(a: SceneTextRun, b: SceneTextRun): boolean {
  return (
    a.fill === b.fill &&
    a.fontFamily === b.fontFamily &&
    a.fontSize === b.fontSize &&
    a.fontWeight === b.fontWeight &&
    a.fontStyle === b.fontStyle &&
    a.textDecoration === b.textDecoration &&
    a.href === b.href
  );
}

/** An element's label look from its colours and its style. */
function textLook(
  colors: ColorResolver,
  style: { underline?: boolean; strikethrough?: boolean }
): LabelLook {
  return {
    colors,
    underline: style.underline,
    strikethrough: style.strikethrough,
  };
}

/** Text lines of `block`, the first line's box top at `top`. */
function lines(
  block: TextBlock,
  x: number,
  top: number,
  anchor: SceneText['textAnchor'],
  fill: string,
  extra?: Partial<SceneText>,
  look?: LabelLook
): SceneText[] {
  const out: SceneText[] = [];
  block.lines.forEach((line, i) => {
    if (line === '') return;
    const t: SceneText = {
      type: 'text',
      x: round2(x),
      y: round2(
        block.tops
          ? top + lineBaseline(block, i)
          : top + i * block.lineHeight + block.baseline
      ),
      fill,
      fontSize: block.font.size,
      fontWeight: block.font.weight,
      textAnchor: anchor,
      text: line,
    };
    const family = fontFamily(block.font);
    if (family !== undefined) t.fontFamily = family;
    if (block.font.italic) t.fontStyle = 'italic';
    if (block.rtl) t.direction = 'rtl';
    const runs =
      look && block.runs?.[i]
        ? sceneRuns(block.runs[i] as BlockRun[], block.font, look)
        : undefined;
    const lines = look && decoration(look.underline, look.strikethrough);
    if (runs) t.runs = runs;
    else if (lines) t.textDecoration = lines;
    out.push({ ...t, ...extra });
  });
  return out;
}

/**
 * Something drawn beneath the edges that a label backing or a hollow
 * arrowhead takes its colour from. A frame or a band is its rectangle; a
 * backdrop is its outline, with no fill when its shape draws none (what is
 * beneath shows through) and a translucent fill when its colour has alpha.
 */
interface Surface {
  rect: Rect;
  /** The fill as drawn; absent when nothing is filled. */
  fill?: string;
  /** Backdrops: the outline, in canvas units. */
  outline?: OutlinePolygon[];
  /** A fill that lets what is beneath show through, because its hex
   *  colour has alpha or its element is drawn below full opacity: the fill
   *  without either, how much of it covers what is beneath, in per cent,
   *  and the ink text on the fill takes (as a node's own label on it
   *  does), if any. */
  blend?: { color: string; percent: number; ink?: string };
  /** A fill that fades across the surface: the colour at a point is the
   *  gradient's there (`fill` holding its first stop), read in the
   *  coordinates of `turn` when the surface is turned. */
  gradient?: Blend;
  turn?: Rotated;
}

/** An element's own opacity as a scene writes it, on an item or on a part
 *  of one: nothing at all for an element drawn in full. */
function atOpacity(
  opacity: number | undefined
): { opacity?: number } | undefined {
  return opacity !== undefined && opacity < 1 ? { opacity } : undefined;
}

/**
 * The theme's shadow an element names, as its item carries it, or
 * undefined when it names none or the theme draws none of that name. The
 * drawing's extent takes in how far the shadow reaches past `box`.
 */
function cast(
  ctx: Ctx,
  name: string | undefined,
  box: Rect
): { shadow: SceneShadow } | undefined {
  const shadow = sceneShadow(ctx.theme, name);
  if (!shadow) return undefined;
  const reach = shadowReach(shadow);
  grow(ctx.extent, {
    x: box.x - reach.left,
    y: box.y - reach.top,
    w: box.w + reach.left + reach.right,
    h: box.h + reach.top + reach.bottom,
  });
  return { shadow };
}

/**
 * `surface` as it is drawn when its element is at `opacity`: its fill
 * mixed over what is beneath by that share, so a label backing or a hollow
 * head over a faded frame, band or backdrop takes the colour seen there
 * and not the fill at full strength. The ink that reads on the fill is kept
 * while the fill covers three quarters or more; below that the colour seen
 * is nearer the ground than the fill, and the theme's own ink reads
 * better.
 */
function fadedSurface(
  ctx: Ctx,
  surface: Surface,
  opacity: number | undefined
): Surface {
  if (!atOpacity(opacity)) return surface;
  const { fill, blend, ...rest } = surface;
  const color = blend?.color ?? fill;
  const percent =
    Math.round((blend?.percent ?? 100) * (opacity as number) * 10) / 10;
  if (color === undefined || percent <= 0) return rest;
  const ink =
    percent < 75
      ? undefined
      : surface.gradient
        ? surface.gradient.ink
        : blend
          ? blend.ink
          : inkBehind(ctx, color, '') || undefined;
  return {
    ...rest,
    blend: { color, percent, ...(ink !== undefined && { ink }) },
  };
}

/**
 * The fill behind a point: the topmost surface drawn there, or the
 * background. A frame holds `p` by its rectangle; a backdrop holds `q`
 * (by default `p`) by its outline, lets what is beneath show through
 * where it has no fill, and is mixed over it where its fill is
 * translucent, as the drawing composites it.
 */
function behind(ctx: Ctx, p: Point, q: Point = p): string {
  return beneath(ctx, ctx.surfaces.length, p, q);
}

/** `behind`, looking only at the surfaces before `end`. */
function beneath(ctx: Ctx, end: number, p: Point, q: Point): string {
  for (let i = end - 1; i >= 0; i--) {
    const s = ctx.surfaces[i] as Surface;
    if (
      s.outline
        ? !holds(s.rect, q) || !insideOutline(s.outline, q)
        : !holds(s.rect, p)
    )
      continue;
    /* On a gradient, the colour it paints at the point, with the ink
       that reads on all of it. */
    const g = s.gradient;
    const at = g && blendAt(g, s.turn ? toOwn(s.turn, q) : s.outline ? q : p);
    if (g && at && at !== g.from && at !== g.to) ctx.mixedInk.set(at, g.ink);
    if (s.blend) {
      const mixed = `color-mix(in srgb, ${at ?? s.blend.color} ${s.blend.percent}%, ${beneath(ctx, i, p, q)})`;
      if (s.blend.ink !== undefined) ctx.mixedInk.set(mixed, s.blend.ink);
      return mixed;
    }
    if (at !== undefined) return at;
    if (s.fill !== undefined) return s.fill;
  }
  return ctx.background;
}

/** A hex colour without its alpha, as `#rrggbb`. */
function opaque(hex: string): string {
  const h = hex.slice(1);
  if (h.length <= 4)
    return `#${h
      .slice(0, 3)
      .split('')
      .map(c => c + c)
      .join('')}`;
  return `#${h.slice(0, 6)}`;
}

/** A node's gradient over `box`, from `first`, the fill it draws without
 *  one: its own `fill` as a solid colour, else its colour's soft tint. Its
 *  line is in the coordinates of the shape's group, moved to the box,
 *  unless `local` is false. */
function nodeBlend(
  ctx: Ctx,
  style: NodeStyle,
  first: string,
  fill: Color | undefined,
  color: Color,
  box: NodeBoxDrawn | Rotated,
  start: StopSpec = fill
    ? { color: fill, tint: 'solid' }
    : { color, tint: 'soft' },
  local = true
): Blend | undefined {
  return blendOf(
    ctx.theme,
    ctx.node,
    ctx.theme.node.color,
    style,
    first,
    start,
    box,
    local
  );
}

/**
 * What a backdrop node is to what lies on it: its outline with its fill,
 * or, for a shape whose outline is not filled, the filled parts it draws
 * (none at all for a shape that fills nothing, so what is beneath shows
 * through).
 */
function backdropSurfaces(
  ctx: Ctx,
  node: DiagramNode,
  box: Rotated,
  text: NodeText | undefined
): Surface[] {
  const def = ctx.shapes.get(
    node.compartments !== undefined ? 'rect' : (text?.shape ?? node.shape)
  );
  const style = text?.styled ?? node.style ?? {};
  const color: Color =
    style.color ?? ctx.branch.get(node.id) ?? ctx.theme.node.color;
  // A turned backdrop covers its turned outline, inside its bounds.
  const rect = rotatedBounds(box);
  const body: Surface = { rect };
  const fill = style.fill;
  if (fill !== undefined && isHexColor(fill) && alphaOf(fill) < 1) {
    const a = alphaOf(fill);
    const ink = inkOnFill(ctx.theme, fill)?.ink;
    if (a > 0)
      body.blend = {
        color: opaque(fill),
        percent: Math.round(a * 1000) / 10,
        ...(ink !== undefined && { ink }),
      };
  } else {
    body.fill = fill ? ctx.node.solid(fill) : ctx.node.soft(color);
    const gradient = nodeBlend(ctx, style, body.fill, fill, color, box);
    if (gradient) {
      body.gradient = gradient;
      if (box.angle) body.turn = box;
    }
  }
  const paint = def.outlinePaint ?? 'body';
  let outline: OutlinePolygon[] = [];
  const parts: string[] = [];
  try {
    outline = placedOutline(def, node, box);
    if (paint !== 'body')
      for (const part of def.parts?.(box.w, box.h, node) ?? [])
        if (part.type === 'path' && part.paint === 'body') parts.push(part.d);
  } catch {
    // A host shape that fails is drawn as a rectangle.
    outline = [];
  }
  if (outline.length === 0) outline = [rotatedCorners(box)];
  const surfaces: Surface[] =
    paint === 'body'
      ? [{ ...body, outline }]
      : paint === 'ink' || paint === 'solid'
        ? [{ rect, outline, fill: ctx.node.solid(color) }]
        : parts
            .map(d => ({ ...body, outline: placedPath(d, box) }))
            .filter(sf => sf.outline.length > 0);
  return surfaces.map(sf => fadedSurface(ctx, sf, style.opacity));
}

/** A point a little way from `a` towards `b`: where a hollow arrowhead at
 *  `a` is drawn, to tell which side of a backdrop's outline it is on. */
function stepTowards(a: Point, b: Point | undefined): Point {
  if (!b) return a;
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const d = Math.hypot(dx, dy);
  if (d === 0) return a;
  const k = Math.min(d, 3) / d;
  return { x: a.x + dx * k, y: a.y + dy * k };
}

/** The backing of an edge's label over `ground`: the ground itself, so
 *  the line breaks for the label, unless the theme gives a label backing
 *  of its own. */
function labelBacking(ctx: Ctx, ground: string): string {
  const t = ctx.theme;
  return t.light.labelBackground || t.dark.labelBackground
    ? 'var(--drawsmith-label-background)'
    : ground;
}

/** The backing an edge's own `labelFill` gives its labels over `ground`:
 *  a palette colour as a node's solid fill is, a hex colour as given, and
 *  a translucent one mixed over the ground, with the ink that reads on it
 *  kept for the words as a translucent fill keeps it. */
function ownBacking(ctx: Ctx, fill: Color, ground: string): string {
  if (!isHexColor(fill) || alphaOf(fill) >= 1) return ctx.edge.solid(fill);
  const mixed = `color-mix(in srgb, ${opaque(fill)} ${Math.round(alphaOf(fill) * 1000) / 10}%, ${ground})`;
  const ink = inkOnFill(ctx.theme, fill)?.ink;
  if (ink !== undefined) ctx.mixedInk.set(mixed, ink);
  return mixed;
}

/** Text colours for a fill the document names, when no text colour is
 *  given: on an author's hex fill, the fixed inks that read on it, because
 *  the fill does not follow the theme; on a palette colour, the theme's ink
 *  for that colour as a fill (`--drawsmith-<key>-on`), for labels and
 *  secondary text alike. Otherwise none, and the theme's colours apply. */
function fixedInk(
  resolver: ColorResolver,
  theme: Theme,
  textColor: Color | undefined,
  fill: Color | undefined
): FixedInk | undefined {
  if (textColor !== undefined || fill === undefined) return undefined;
  if (isHexColor(fill)) return inkOnFill(theme, fill);
  const on = resolver.on(fill);
  return on === undefined ? undefined : { ink: on, muted: on };
}

/** A palette colour's variable as the scene writes it, to read the key
 *  back from a backing. */
const PALETTE_VAR = /^var\(--drawsmith-([a-z]+)\)$/;

/** The colour for text drawn on a backing: when what is behind it is a
 *  fill the document named (an author's hex fill, or a palette colour used
 *  as a solid fill, on a highlighted band or a frame), the ink that reads
 *  on that fill; otherwise `fallback`. */
function inkBehind(ctx: Ctx, backing: string, fallback: string): string {
  const mixed = ctx.mixedInk.get(backing);
  if (mixed !== undefined) return mixed;
  if (isHexColor(backing))
    return inkOnFill(ctx.theme, backing)?.ink ?? fallback;
  const key = PALETTE_VAR.exec(backing)?.[1];
  return key !== undefined && key in ctx.theme.light.palette
    ? (ctx.node.on(key as Color) ?? fallback)
    : fallback;
}

/** Whether `el` or anything inside it is filled with `paint`. */
function paints(el: SceneElement, paint: string): boolean {
  return el.type === 'g'
    ? el.children.some(c => paints(c, paint))
    : el.type === 'path' && el.fill === paint;
}

/** A frame's gradient over `box`, from `first`, the fill it draws without
 *  one: its own `fill`, else its colour's `tint`. */
function groupBlend(
  ctx: Ctx,
  style: GroupStyle,
  first: string,
  color: Color,
  tint: 'soft' | 'faint',
  box: Rect
): Blend | undefined {
  return blendOf(
    ctx.theme,
    ctx.frame,
    ctx.theme.frame.color,
    style,
    first,
    style.fill ? { color: style.fill, tint: 'solid' } : { color, tint },
    box
  );
}

/** A group title's colour: the author's, else the ink for a fill the
 *  author named, else the text form of the frame's own colour. */
function titleColor(ctx: Ctx, style: GroupStyle, color: Color): string {
  if (style.textColor) return ctx.frame.solid(style.textColor);
  return (
    fixedInk(ctx.frame, ctx.theme, undefined, style.fill)?.ink ??
    ctx.frame.text(color)
  );
}

/** The dash pattern an outline is drawn with: a node's or frame's own
 *  `style.dash` (true takes `base`, else the theme's dash for lines;
 *  false is solid), else `base`; and when it is dashed and
 *  `style.dashStyle` is `dotted`, `dot`, else the theme's dot for lines,
 *  in its place. Undefined for a solid outline. */
function outlineDash(
  ctx: Ctx,
  style: { dash?: boolean; dashStyle?: DashStyle },
  base = '',
  dot = ''
): string | undefined {
  const own = style.dash;
  if (own === false) return undefined;
  const dash =
    own === true ? base.trim() || ctx.theme.edge.dash.trim() : base.trim();
  if (dash === '') return undefined;
  return style.dashStyle === 'dotted' ? dotOf(ctx, dot) : dash;
}

/** The dot pattern: `own`, else the theme's for lines, else its dash. */
function dotOf(ctx: Ctx, own = ''): string {
  return own.trim() || ctx.theme.edge.dot.trim() || ctx.theme.edge.dash;
}

/** The pattern an edge's line is drawn with, undefined when solid: its
 *  own `dash`, else dashed for a return message; dotted by `dashStyle`. */
function lineDash(
  edge: DiagramEdge,
  message: boolean,
  ctx: Ctx
): string | undefined {
  const dashed = edge.dash ?? (message && edge.messageType === 'return');
  if (!dashed) return undefined;
  return edge.dashStyle === 'dotted' ? dotOf(ctx) : ctx.theme.edge.dash;
}

function frameItem(
  ctx: Ctx,
  group: DiagramGroup,
  box: Rect,
  text: GroupText | undefined
): [SceneItem, SceneItem?] {
  const th = ctx.theme.frame;
  const style = group.style ?? {};
  const color: Color = style.color ?? th.color;
  const stroke = ctx.frame.solid(color);
  const fill = style.fill
    ? ctx.frame.solid(style.fill)
    : ctx.frame.faint(color);
  // A header is the band at the top alone: what the frame holds stands
  // on whatever is beneath it.
  const drawn: Rect = style.header
    ? {
        x: box.x,
        y: box.y,
        w: box.w,
        h: Math.min(box.h, headerDepth(text?.title, th.titleInset)),
      }
    : box;
  const blend = groupBlend(ctx, style, fill, color, 'faint', drawn);
  const sw = style.strokeWidth ?? th.strokeWidth;
  const dash = outlineDash(ctx, style, th.dash, th.dot);
  const faded = atOpacity(style.opacity);
  ctx.surfaces.push(
    fadedSurface(
      ctx,
      { rect: drawn, fill, ...(blend && { gradient: blend }) },
      style.opacity
    )
  );
  grow(ctx.extent, box);
  const shadow = cast(ctx, style.shadow, drawn);
  const elements: SceneElement[] = [
    ...(blend ? [blend.element] : []),
    {
      type: 'path',
      d: rectPath(
        drawn.x,
        drawn.y,
        drawn.w,
        drawn.h,
        style.radius ?? th.radius
      ),
      fill: blend ? blend.paint : fill,
      stroke: sw > 0 ? stroke : 'none',
      ...(sw > 0 && { strokeWidth: sw }),
      ...(sw > 0 && dash && { strokeDasharray: dash }),
    },
  ];
  let title = text?.title;
  if (title) {
    const inset = th.titleInset;
    /* A title wider than its frame is cut to the longest measured cut that
       fits, so it never runs past the frame. */
    const room = box.w - 2 * inset;
    if (title.w > room + 0.01) {
      const cuts = text?.cuts ?? [];
      let cut = cuts[0];
      for (const c of cuts) if (c.w <= room + 0.01) cut = c;
      if (cut) {
        const one: TextBlock = {
          ...title,
          lines: [cut.text],
          widths: [cut.w],
          w: cut.w,
          h: title.tops ? (title.tops[1] ?? title.h) : title.lineHeight,
        };
        if (cut.runs) one.runs = [cut.runs];
        if (title.tops) one.tops = title.tops.slice(0, 1);
        if (title.baselines) one.baselines = title.baselines.slice(0, 1);
        title = one;
      }
    }
    const x = title.rtl ? box.x + box.w - inset : box.x + inset;
    const top = box.y + Math.round(inset * 0.6);
    /* The title is drawn above the edges, on a backing of the frame's own
       fill, so an edge that crosses it passes under it rather than through
       the letters. Over a faded frame the backing is the frame's fill as
       seen there, itself opaque, and only the words fade: a backing faded
       with them would lie over the frame a second time as a darker patch,
       and let the edge through. */
    const pad = th.titlePad;
    const left = title.rtl ? x - title.w : x;
    const backing =
      faded || blend
        ? behind(ctx, { x: left + title.w / 2, y: top + title.h / 2 })
        : fill;
    const titleItem: SceneItem = {
      kind: 'group',
      id: group.id,
      part: 'frame-title',
      elements: [
        {
          type: 'path',
          d: rectPath(
            round2(left - pad),
            round2(top),
            round2(title.w + 2 * pad),
            round2(title.h),
            ctx.theme.edge.labelRadius
          ),
          fill: backing,
          stroke: 'none',
        },
        ...lines(
          title,
          x,
          top,
          anchorFor(title.rtl ? 'right' : 'left', title.rtl),
          /* On a faded fill the author named, the ink for that fill
             only while it still reads there, and the theme's ink below
             that: the frame's own colour was not chosen to read on it. */
          (faded || blend) && !style.textColor && (style.fill || blend)
            ? inkBehind(ctx, backing, blend ? blend.ink : INK)
            : titleColor(ctx, style, color),
          faded,
          textLook(ctx.frame, style)
        ),
      ],
    };
    return [
      {
        kind: 'group',
        id: group.id,
        part: 'frame',
        ...faded,
        ...shadow,
        elements,
      },
      titleItem,
    ];
  }
  return [
    {
      kind: 'group',
      id: group.id,
      part: 'frame',
      ...faded,
      ...shadow,
      elements,
    },
  ];
}

/** A stack's rail (`GroupStyle.rail`): a line in the frame's colour, as
 *  thick as a line, beneath the stack's members. */
function railItem(ctx: Ctx, group: DiagramGroup, rail: Rail): SceneItem {
  const style = group.style ?? {};
  const color: Color = style.color ?? ctx.theme.frame.color;
  const dash =
    style.rail === 'dashed'
      ? ctx.theme.edge.dash
      : style.rail === 'dotted'
        ? dotOf(ctx)
        : undefined;
  grow(ctx.extent, {
    x: Math.min(rail.from.x, rail.to.x),
    y: Math.min(rail.from.y, rail.to.y),
    w: Math.abs(rail.to.x - rail.from.x),
    h: Math.abs(rail.to.y - rail.from.y),
  });
  return {
    kind: 'group',
    id: group.id,
    part: 'rail',
    ...atOpacity(style.opacity),
    elements: [
      {
        type: 'path',
        d: `M${fmtPoint(rail.from.x, rail.from.y)}L${fmtPoint(rail.to.x, rail.to.y)}`,
        fill: 'none',
        stroke: ctx.frame.solid(color),
        strokeWidth: ctx.theme.edge.strokeWidth,
        ...(dash && { strokeDasharray: dash }),
      },
    ],
  };
}

function collapsedItem(
  ctx: Ctx,
  group: DiagramGroup,
  box: Rect,
  text: GroupText | undefined
): SceneItem {
  const th = ctx.theme.frame;
  const style = group.style ?? {};
  const color: Color = style.color ?? th.color;
  const stroke = ctx.frame.solid(color);
  const fill = style.fill ? ctx.frame.solid(style.fill) : ctx.frame.soft(color);
  const blend = groupBlend(ctx, style, fill, color, 'soft', box);
  const sw = style.strokeWidth ?? th.strokeWidth;
  const r = style.radius ?? th.radius;
  const dash = outlineDash(ctx, style);
  const outline = (dx: number) => ({
    type: 'path' as const,
    d: rectPath(box.x + dx, box.y + dx, box.w, box.h, r),
    fill: blend ? blend.paint : fill,
    stroke: sw > 0 ? stroke : 'none',
    ...(sw > 0 && { strokeWidth: sw }),
    ...(sw > 0 && dash && { strokeDasharray: dash }),
  });
  /* A second card peeking out behind the box says it holds more. */
  const off = th.stackOffset;
  const elements: SceneElement[] = [
    ...(blend ? [blend.element] : []),
    outline(off),
    outline(0),
  ];
  const stack = { ...box, w: box.w + off, h: box.h + off };
  grow(ctx.extent, stack);
  const shadow = cast(ctx, style.shadow, stack);
  const title = text?.title;
  if (title)
    elements.push(
      ...lines(
        title,
        box.x + box.w / 2,
        box.y + (box.h - title.h) / 2,
        'middle',
        blend && !style.textColor ? blend.ink : titleColor(ctx, style, color),
        undefined,
        textLook(ctx.frame, style)
      )
    );
  return {
    kind: 'group',
    id: group.id,
    part: 'collapsed',
    ...atOpacity(style.opacity),
    ...shadow,
    elements,
  };
}

/** The width of a mind map's branch where it leaves a node `depth` levels
 *  down its tree. */
function branchWidth(ctx: Ctx, depth: number): number {
  const t = ctx.theme.mindmap;
  let w = t.branchWidth;
  for (let i = 0; i < depth && w > t.branchLeast; i++) w *= t.branchStep;
  return Math.max(t.branchLeast, w);
}

/**
 * The filled, thinning shape a mind map draws a branch as, when the theme
 * tapers branches: a curved line of the tree with no width, dash or
 * arrowhead of its own, from the width at its parent's depth to the width
 * one level further out. Undefined for any other line, drawn as a line.
 */
function taperOf(
  ctx: Ctx,
  edge: DiagramEdge,
  routing: Routing,
  heads: { from: ArrowHead; to: ArrowHead },
  dash: boolean,
  points: Point[]
): string | undefined {
  const mind = ctx.mind;
  if (
    !mind ||
    !ctx.theme.mindmap.taper ||
    !mind.lines.has(edge.id) ||
    routing !== 'curved' ||
    dash ||
    edge.style?.strokeWidth !== undefined ||
    heads.from !== 'none' ||
    heads.to !== 'none'
  )
    return undefined;
  const depth = mind.depth.get(edge.from) ?? 0;
  const from = branchWidth(ctx, depth);
  const to = branchWidth(ctx, depth + 1);
  // A canvas of many maps draws the same branches again after an edit
  // beside them: each shape is worked out once.
  let key = `${from} ${to}`;
  for (const p of points) key += ` ${p.x} ${p.y}`;
  if (TAPERS.has(key)) return TAPERS.get(key);
  if (TAPERS.size >= TAPERS_KEPT) TAPERS.clear();
  const d = taperedPath(points, from, to);
  TAPERS.set(key, d);
  return d;
}

/** The branch shapes worked out lately, by their widths and points. */
const TAPERS = new Map<string, string | undefined>();
/** How many are kept before they are forgotten all at once. */
const TAPERS_KEPT = 8192;

function edgeItems(
  ctx: Ctx,
  edge: DiagramEdge,
  path: EdgePath,
  text: EdgeText | undefined,
  nodeColor: (id: Id) => Color | undefined,
  jumps: LineJumps | undefined
): SceneItem[] {
  const points = cleanPoints(path.points);
  if (points.length < 2) return [];
  const th = ctx.theme.edge;
  const style = edge.style ?? {};
  const message = edge.variant === 'message';
  // A mind map's branch lines take the colour of the node they lead to.
  const own =
    style.color ??
    (message
      ? nodeColor(edge.from)
      : ctx.branch.size > 0 && (ctx.branchLines?.has(edge.id) ?? true)
        ? (ctx.nodes.get(edge.to)?.style?.color ?? ctx.branch.get(edge.to))
        : undefined);
  const color = own !== undefined ? ctx.edge.solid(own) : EDGE;
  const sw = style.strokeWidth ?? th.strokeWidth;
  const routing = routingOf(ctx.doc, edge);
  const pattern = lineDash(edge, message, ctx);
  const dash = pattern !== undefined;
  const heads = headsOf(edge);
  const taper = taperOf(ctx, edge, routing, heads, dash, points);
  if (taper)
    return [
      {
        kind: 'edge',
        id: edge.id,
        part: 'edge',
        ...atOpacity(style.opacity),
        elements: [
          {
            type: 'path',
            d: taper,
            fill: color,
            stroke: 'none',
            'data-drawsmith-piece': 'solid',
          },
        ],
      },
      ...labelItems(
        ctx,
        edge,
        path,
        text,
        points,
        headScale(th.arrowScale, sw)
      ),
    ];
  const scale = headScale(th.arrowScale, sw);
  const dirs = endDirections(points, routing);
  const line = insetEnds(
    points,
    dirs,
    headInset(heads.from, scale),
    headInset(heads.to, scale)
  );
  const first = points[0] as Point;
  const last = points[points.length - 1] as Point;
  for (const p of points)
    grow(ctx.extent, { x: p.x - 6, y: p.y - 6, w: 12, h: 12 });
  // A tree's lines to the children of one parent lie on one another where
  // they are shared, so their corners are square.
  const corner = layoutOf(ctx.doc) === 'tree' ? 0 : th.cornerRadius;
  const offset =
    pattern !== undefined && path.dashFrom === 'to'
      ? dashFromEnd(pattern, edgePathLength(line, routing, corner))
      : undefined;
  const elements: SceneElement[] = [
    {
      type: 'path',
      d: edgePathData(
        line,
        routing,
        corner,
        jumps && (seg => jumps[seg] ?? '')
      ),
      fill: 'none',
      stroke: color,
      strokeWidth: sw,
      ...(pattern !== undefined && { strokeDasharray: pattern }),
      ...(offset !== undefined && { strokeDashoffset: offset }),
      strokeLinejoin: 'round',
      'data-drawsmith-piece': 'line',
    },
    ...headPaths(
      heads.from,
      first,
      dirs.start,
      scale,
      color,
      behind(ctx, first, stepTowards(first, points[1])),
      sw
    ),
    ...headPaths(
      heads.to,
      last,
      dirs.end,
      scale,
      color,
      behind(ctx, last, stepTowards(last, points[points.length - 2])),
      sw
    ),
  ];
  return [
    {
      kind: 'edge',
      id: edge.id,
      part: 'edge',
      ...atOpacity(style.opacity),
      elements,
    },
    ...labelItems(ctx, edge, path, text, points, scale),
  ];
}

/** The dash offset that counts `dash` (a dash array) from the far end of a
 *  line `length` long, so it starts there with a whole dash: merged lines
 *  of different lengths then fall in step on the stretch they share.
 *  Undefined for a pattern that draws no dashes, and 0 is left out. */
function dashFromEnd(dash: string, length: number): number | undefined {
  const list = dash
    .trim()
    .split(/[\s,]+/)
    .map(Number);
  if (list.length === 0 || list.some(n => !Number.isFinite(n) || n < 0))
    return undefined;
  const period = list.reduce((a, b) => a + b, 0) * (list.length % 2 ? 2 : 1);
  if (!(period > 0)) return undefined;
  const first = list[0] as number;
  const offset =
    Math.round(((((first - length) % period) + period) % period) * 100) / 100;
  return offset === 0 || offset === period ? undefined : offset;
}

/** An edge's labels on their backings, as one item; none when it has no
 *  labels. */
function labelItems(
  ctx: Ctx,
  edge: DiagramEdge,
  path: EdgePath,
  text: EdgeText | undefined,
  points: Point[],
  scale: number
): SceneItem[] {
  const th = ctx.theme.edge;
  const style = edge.style ?? {};
  const labels: SceneElement[] = [];
  for (const key of ['label', 'fromLabel', 'toLabel'] as const) {
    const block = text?.[key];
    if (!block) continue;
    const w = block.w + 2 * th.labelPadX;
    const h = block.h + 2 * th.labelPadY;
    let rect = path[key];
    if (!rect) {
      /* Layout gave no box: the middle label sits on the middle of the
         line, the end labels a little way along from each end, beside it. */
      const at =
        key === 'label'
          ? midpoint(points)
          : along(
              key === 'fromLabel' ? points : [...points].reverse(),
              18 * scale
            );
      const side = key === 'label' ? 0 : 1;
      const cx = at.p.x - at.dir.y * side * (w / 2 + 4);
      const cy = at.p.y + at.dir.x * side * (h / 2 + 4);
      rect = { x: cx - w / 2, y: cy - h / 2, w, h };
    }
    grow(ctx.extent, rect);
    const center = { x: rect.x + rect.w / 2, y: rect.y + rect.h / 2 };
    const ground = behind(ctx, center);
    const own = style.labelFill;
    const backing =
      own !== undefined
        ? ownBacking(ctx, own, ground)
        : th.labelBacking
          ? labelBacking(ctx, ground)
          : ground;
    if (th.labelBacking || own !== undefined)
      labels.push({
        type: 'path',
        d: rectPath(
          round2(center.x - w / 2),
          round2(center.y - h / 2),
          round2(w),
          round2(h),
          th.labelRadius
        ),
        fill: backing,
        stroke: 'none',
      });
    labels.push(
      ...lines(
        block,
        center.x,
        center.y - block.h / 2,
        'middle',
        style.textColor
          ? ctx.edge.solid(style.textColor)
          : inkBehind(ctx, backing, INK),
        /* The words fade with the line; the backing does not, or the line
           would show through them. */
        { ...LABEL, ...atOpacity(style.opacity) },
        textLook(ctx.edge, style)
      )
    );
  }
  return labels.length
    ? [{ kind: 'edge', id: edge.id, part: 'edge-label', elements: labels }]
    : [];
}

/** What one node draws: its own item, and for a lifeline the stem drawn
 *  beneath the messages. */
interface NodeDrawing {
  item: SceneItem;
  /** Painted beneath the edges, so messages and their labels cross over
   *  it. */
  under?: SceneItem;
}

/** Whether a node is drawn as a sequence fragment, whose band may be the
 *  backing of other items. The same choice of shape as `nodeItem`. */
function isFragment(
  ctx: Ctx,
  node: DiagramNode,
  text: NodeText | undefined
): boolean {
  const name =
    node.compartments !== undefined ? 'rect' : (text?.shape ?? node.shape);
  return text !== undefined && ctx.shapes.get(name).name === 'fragment';
}

/** A node's own item: the one that carries its link and its shadow, at
 *  the node's own opacity as every item of an element is. */
function nodePart(
  ctx: Ctx,
  node: DiagramNode,
  box: Rect,
  elements: SceneElement[]
): SceneItem {
  return {
    kind: 'node',
    id: node.id,
    part: 'node',
    ...(node.link !== undefined && { href: node.link }),
    ...atOpacity(node.style?.opacity),
    ...cast(ctx, node.style?.shadow, box),
    elements,
  };
}

/** A node's box as layout gives it: the box before turning, and for some
 *  shapes more. */
type NodeBoxDrawn = Rect & {
  angle?: number;
  flipX?: true;
  flipY?: true;
  stem?: number;
  sections?: number[];
};

/**
 * A node's items. A turned node is drawn as it would be unturned, and its
 * item carries the turn (`SceneItem.rotation`, about the centre of its
 * box), which every writer applies to all of it: shape, label, icon and
 * shadow. The drawing's extent takes in the turned corners of everything
 * the node reaches.
 */
function nodeItem(
  ctx: Ctx,
  given: DiagramNode,
  box: NodeBoxDrawn,
  text: NodeText | undefined,
  messageY: (index: number) => number | undefined,
  bottom: number
): NodeDrawing {
  // A node its kind's look styles is drawn in the style it was measured
  // in.
  const node = text?.styled ? { ...given, style: text.styled } : given;
  const angle = box.angle === undefined ? 0 : normalAngle(box.angle);
  if (angle === 0) return nodeDrawing(ctx, node, box, text, messageY, bottom);
  const outer = ctx.extent;
  const own: Extent = {
    x0: Number.POSITIVE_INFINITY,
    y0: Number.POSITIVE_INFINITY,
    x1: Number.NEGATIVE_INFINITY,
    y1: Number.NEGATIVE_INFINITY,
  };
  ctx.extent = own;
  let drawn: NodeDrawing;
  try {
    drawn = nodeDrawing(ctx, node, box, text, messageY, bottom);
  } finally {
    ctx.extent = outer;
  }
  const rotation = { angle, x: box.x + box.w / 2, y: box.y + box.h / 2 };
  if (Number.isFinite(own.x0)) {
    const reach = {
      x: own.x0,
      y: own.y0,
      w: own.x1 - own.x0,
      h: own.y1 - own.y0,
    };
    const turn = { ...box, angle };
    const corners = [
      { x: reach.x, y: reach.y },
      { x: reach.x + reach.w, y: reach.y },
      { x: reach.x + reach.w, y: reach.y + reach.h },
      { x: reach.x, y: reach.y + reach.h },
    ].map(p => toPage(turn, p));
    grow(outer, boundsOf(corners));
  }
  const { elements, ...tags } = drawn.item;
  return { ...drawn, item: { ...tags, rotation, elements } };
}

/** A node's items, drawn unturned. */
function nodeDrawing(
  ctx: Ctx,
  node: DiagramNode,
  box: NodeBoxDrawn,
  text: NodeText | undefined,
  messageY: (index: number) => number | undefined,
  bottom: number
): NodeDrawing {
  const th = ctx.theme.node;
  const style = node.style ?? {};
  const compartments = node.compartments !== undefined;
  /* Sizing decided what the node is drawn as (an `icon` node without its
     glyph is a rounded box); a node sizing never saw falls back to its own
     shape. */
  const def = ctx.shapes.get(
    compartments ? 'rect' : (text?.shape ?? node.shape)
  );
  if (def.name === 'fragment' && text)
    return fragmentDrawing(ctx, node, box, text, messageY);
  /* An activation bar is part of its lifeline: it takes the lifeline's
     colour unless it names its own. */
  const owner =
    def.name === 'rect' && node.lifeline !== undefined
      ? ctx.nodes.get(node.lifeline)
      : undefined;
  const color: Color =
    style.color ?? owner?.style?.color ?? ctx.branch.get(node.id) ?? th.color;
  const stroke = ctx.node.solid(color);
  /* A mind map's look: the root's outline bolder, a first-level branch a
     pill filled with its colour, a leaf its text on a line. */
  const look = text?.look;
  const underline = text?.underline === true;
  const pill = look === 'branch' && style.fill === undefined;
  const sw =
    style.strokeWidth ??
    (look === 'root' ? ctx.theme.mindmap.rootStrokeWidth : th.strokeWidth);
  const actor = text?.figure === 'actor';
  const dash = outlineDash(ctx, style);
  /* A bar is narrow, so its corners stay small: rounded like a node's they
     would turn a short bar into a circle. Every other corner is the
     outline's, from the registry's corner scale. */
  const drawn =
    owner && style.radius === undefined
      ? {
          ...node,
          style: { ...style, radius: ctx.theme.sequence.barRadius },
        }
      : node;
  /* An actor is its person figure and its name, with no box. */
  const fill =
    actor || underline
      ? 'none'
      : style.fill
        ? ctx.node.solid(style.fill)
        : pill
          ? stroke
          : ctx.node.soft(color);
  let blend = nodeBlend(
    ctx,
    style,
    fill,
    style.fill,
    color,
    box,
    pill ? { color, tint: 'solid' } : undefined
  );
  // A flipped node is drawn by its shape mirrored inside its box.
  const shape = shapeElements(mirroredShape(def, box), drawn, box, {
    fill: blend ? blend.paint : fill,
    stroke: sw > 0 && !actor && !underline ? stroke : 'none',
    strokeWidth: sw,
    textSize: th.shapeTextSize,
    ...(dash && { dash }),
  });
  // A shape that fills nothing has no gradient, nor its words the ink.
  if (blend && !paints(shape, blend.paint)) blend = undefined;
  const elements: SceneElement[] = [];
  grow(ctx.extent, box);
  let under: SceneItem | undefined;
  if (def.name === 'lifeline') {
    const stem = stemElements(ctx, node, box, stroke, bottom);
    if (stem.length)
      under = {
        kind: 'node',
        id: node.id,
        part: 'stem',
        ...atOpacity(style.opacity),
        elements: stem,
      };
  }
  if (blend) elements.push(blend.element);
  elements.push(shape);
  if (underline) {
    const y = round2(box.y + box.h);
    const depth = ctx.mind?.depth.get(node.id);
    elements.push({
      type: 'path',
      d: `M${fmtPoint(box.x, y)} L${fmtPoint(box.x + box.w, y)}`,
      fill: 'none',
      stroke,
      // As wide as the tapered branch where it arrives, so the two meet.
      strokeWidth:
        ctx.theme.mindmap.taper && depth !== undefined
          ? round2(branchWidth(ctx, depth))
          : ctx.theme.mindmap.underlineWidth,
      strokeLinecap: 'round',
      'data-drawsmith-piece': 'stroke',
    });
  }
  /* The icon takes the node's icon colour, else its own colour. */
  const iconColor = ctx.node.solid(style.iconColor ?? color);
  if (actor && text?.icon)
    elements.push(
      glyphElement(
        text.icon,
        box.x + (box.w - text.icon.size) / 2,
        box.y + text.icon.y,
        iconColor
      )
    );
  else if (actor) elements.push(...actorMark(ctx, box, stroke, color));
  /* Text on an author's hex fill cannot follow the theme, because the fill
     does not: it takes whichever fixed ink reads better on that fill. On
     a gradient it takes the ink that reads on both its colours. */
  const fixed =
    blend && !style.textColor
      ? blend
      : fixedInk(ctx.node, ctx.theme, style.textColor, style.fill);
  const ink = style.textColor
    ? ctx.node.solid(style.textColor)
    : (fixed?.ink ?? (pill ? (ctx.node.on(color) ?? INK) : INK));
  /* Secondary text (stereotypes, key columns) is muted unless the author
     chose a text colour, which was chosen against the node's own fill. */
  const muted = style.textColor ? ink : (fixed?.muted ?? MUTED);
  const own = nodePadding(def, style.padding, th.padding);
  // A leaf on a line has its text just above the line.
  const pad = underline ? { ...own, b: ctx.theme.mindmap.underlinePadY } : own;
  if (text?.compartments) {
    const tc = ctx.theme.compartment;
    let top = box.y + tc.padY;
    const cx = box.x + box.w / 2;
    if (text.stereotype) {
      elements.push(...lines(text.stereotype, cx, top, 'middle', muted));
      top += text.stereotype.h;
    }
    elements.push(
      ...lines(
        text.label,
        cx,
        top,
        'middle',
        ink,
        undefined,
        textLook(ctx.node, style)
      )
    );
    const left = box.x + pad.l;
    const right = box.x + box.w - pad.r;
    for (const comp of text.compartments) {
      const y = round2(box.y + comp.y);
      if (y >= box.y + box.h - 0.5) break;
      elements.push({
        type: 'line',
        x1: round2(box.x),
        y1: y,
        x2: round2(box.x + box.w),
        y2: y,
        stroke,
        strokeWidth: 1,
        'data-drawsmith-piece': 'stroke',
      });
      let rowTop = y + tc.padY;
      for (const row of comp.rows) {
        if (rowTop >= box.y + box.h) break;
        row.forEach((cell, i) => {
          const key = comp.key && i === 0;
          const rtl = cell.rtl && row.length === 1;
          const x = rtl ? right : left + (comp.columns[i] ?? 0);
          elements.push(
            ...lines(
              cell,
              x,
              rowTop,
              anchorFor(rtl ? 'right' : 'left', cell.rtl),
              key ? muted : ink,
              key ? { fontWeight: tc.keyWeight } : undefined
            )
          );
        });
        rowTop += row.reduce((m, c) => Math.max(m, c.h), 0);
      }
    }
  } else if (text) {
    const label = text.label;
    if (def.name === 'icon' && text.icon) {
      /* The glyph and its label under it, on the canvas with no box. */
      const cx = box.x + box.w / 2;
      const icon = text.icon;
      elements.push(
        glyphElement(icon, cx - icon.size / 2, box.y + icon.y, iconColor)
      );
      const onCanvas = style.textColor ? ink : INK;
      let top = box.y + text.iconRoom;
      if (text.stereotype) {
        elements.push(...lines(text.stereotype, cx, top, 'middle', MUTED));
        top += text.stereotype.h;
      }
      elements.push(
        ...lines(
          label,
          cx,
          top,
          'middle',
          onCanvas,
          undefined,
          textLook(ctx.node, style)
        )
      );
      /* A label wider than a box the author sized stands out on both
         sides; the drawing's extent takes it in. */
      const wide = Math.max(label.w, text.stereotype?.w ?? 0);
      grow(ctx.extent, {
        x: cx - wide / 2,
        y: box.y,
        w: wide,
        h: Math.max(box.h, top + label.h - box.y),
      });
    } else if (text.placement === 'below') {
      const top = box.y + box.h + th.besideGap;
      /* Below the figure the label sits on the canvas, not on the fill. */
      const onCanvas = style.textColor ? ink : INK;
      elements.push(
        ...lines(
          label,
          box.x + box.w / 2,
          top,
          'middle',
          onCanvas,
          undefined,
          textLook(ctx.node, style)
        )
      );
      grow(ctx.extent, {
        x: box.x + box.w / 2 - label.w / 2,
        y: top,
        w: label.w,
        h: label.h,
      });
    } else {
      /* The words, and with an icon the block of both: the glyph above the
         words or beside them. The block is what the alignment places. */
      const part = actor ? undefined : text.icon;
      const worded = label.lines.some(l => l !== '') || !!text.stereotype;
      const wordsH = worded ? label.h + (text.stereotype?.h ?? 0) : 0;
      const wordsW = worded ? Math.max(label.w, text.stereotype?.w ?? 0) : 0;
      const block = iconBlock(part, { w: wordsW, h: wordsH });
      /* On a flipped node the box the label is laid out in is mirrored
         as a rectangle, and the words are laid out in it as ever. */
      const c = mirrorRect(
        contentBox(
          def,
          node,
          box.w,
          box.h,
          pad,
          text.iconRoom,
          part ? block.h : label.h + (text.stereotype?.h ?? 0)
        ),
        box.w,
        box.h,
        box
      );
      const left = box.x + c.x;
      /* Text inside a curved or slanted outline is always centred: only
         there does it have the room it was fitted to. A text element's
         words start where they are read from, as a paragraph's do: at
         the left, or at the right for right-to-left words, and at the
         top. */
      const round = fitsOutline(def);
      const words = def.name === 'text';
      const align = round
        ? 'center'
        : (style.align ?? (words ? (label.rtl ? 'right' : 'left') : 'center'));
      const valign = round
        ? 'middle'
        : (style.valign ??
          (words
            ? 'top'
            : text.iconRoom > 0 || underline
              ? 'bottom'
              : 'middle'));
      const blockH = part ? block.h : label.h + (text.stereotype?.h ?? 0);
      let top = box.y + c.y;
      if (valign === 'middle') top += (c.h - blockH) / 2;
      else if (valign === 'bottom') top += c.h - blockH;
      let x =
        align === 'left'
          ? left
          : align === 'right'
            ? left + c.w
            : left + c.w / 2;
      if (part) {
        const size = part.size;
        // The block's left edge, where the alignment puts it.
        const bx =
          align === 'left'
            ? left
            : align === 'right'
              ? left + c.w - block.w
              : left + (c.w - block.w) / 2;
        if (part.place === 'above') {
          const gx =
            align === 'left'
              ? bx
              : align === 'right'
                ? bx + block.w - size
                : bx + (block.w - size) / 2;
          elements.push(glyphElement(part, gx, top, iconColor));
          top += size + part.gap;
        } else {
          /* Beside the words, on the side they are read from for `before`:
             the left of left-to-right words, the right of the others. */
          const atLeft = (part.place === 'before') !== label.rtl;
          elements.push(
            glyphElement(
              part,
              atLeft ? bx : bx + block.w - size,
              top + (block.h - size) / 2,
              iconColor
            )
          );
          const from = atLeft ? bx + size + part.gap : bx;
          x =
            align === 'left'
              ? from
              : align === 'right'
                ? from + wordsW
                : from + wordsW / 2;
          top += (block.h - wordsH) / 2;
        }
      }
      if (text.stereotype) {
        elements.push(
          ...lines(
            text.stereotype,
            x,
            top,
            anchorFor(align, text.stereotype.rtl),
            muted
          )
        );
        top += text.stereotype.h;
      }
      elements.push(
        ...lines(
          label,
          x,
          top,
          anchorFor(align, label.rtl),
          // Words with no box are on the canvas, not on a fill.
          words && !style.textColor ? INK : ink,
          undefined,
          textLook(ctx.node, style)
        )
      );
    }
  }
  /* Every line of text drawn here is the node's label, for a mark's
     text colour: on its fill, or on the canvas when it is drawn under a
     shape's figure, an icon or an actor's figure. An actor's box is
     drawn as nothing, so a mark must not draw it either. */
  const onCanvas =
    actor ||
    underline ||
    (def.name === 'icon' && text?.icon !== undefined) ||
    def.name === 'text' ||
    text?.placement === 'below';
  for (const el of elements)
    if (el.type === 'text')
      el['data-drawsmith-piece'] = onCanvas ? 'caption' : 'label';
  if (text?.count)
    elements.push(...countElements(ctx, node, box, text.count, color));
  // A leaf on a line has no box either: a mark colours its line.
  if (actor || underline)
    for (const el of shape.children)
      if (el.type !== 'g') delete el['data-drawsmith-piece'];
  const item = nodePart(ctx, node, box, elements);
  return under ? { item, under } : { item };
}

/** The way out of a folded node, away from its parent: where its hidden
 *  children would be drawn. */
function farSide(ctx: Ctx, id: Id, box: Rect): { x: number; y: number } {
  const radial = ctx.mind !== undefined && (ctx.mind.nodes?.has(id) ?? true);
  const up = ctx.parents?.get(id);
  const pb = up === undefined ? undefined : ctx.boxes.get(up);
  const rtl = ctx.doc.direction === 'RL';
  if (!pb) {
    if (radial) return { x: rtl ? -1 : 1, y: 0 };
    const dir = ctx.doc.direction ?? 'TB';
    return dir === 'LR'
      ? { x: 1, y: 0 }
      : dir === 'RL'
        ? { x: -1, y: 0 }
        : { x: 0, y: dir === 'BT' ? -1 : 1 };
  }
  const dx = box.x + box.w / 2 - (pb.x + pb.w / 2);
  const dy = box.y + box.h / 2 - (pb.y + pb.h / 2);
  if (radial || Math.abs(dx) > Math.abs(dy))
    return { x: dx < 0 ? -1 : 1, y: 0 };
  return { x: 0, y: dy < 0 ? -1 : 1 };
}

/** The count a folded node shows of what it hides: a small pill just
 *  beyond the side its hidden children would be drawn on. */
function countElements(
  ctx: Ctx,
  node: DiagramNode,
  box: Rect,
  count: TextBlock,
  color: Color
): SceneElement[] {
  const pad = ctx.theme.mindmap.countPad;
  const w = count.w + 2 * pad;
  const h = count.h + pad;
  const out = farSide(ctx, node.id, box);
  const cx = box.x + box.w / 2;
  const cy = box.y + box.h / 2;
  const x =
    out.x > 0 ? box.x + box.w + pad : out.x < 0 ? box.x - pad - w : cx - w / 2;
  const y =
    out.y > 0 ? box.y + box.h + pad : out.y < 0 ? box.y - pad - h : cy - h / 2;
  grow(ctx.extent, { x, y, w, h });
  const ink = ctx.node.text(color);
  return [
    {
      type: 'path',
      d: rectPath(round2(x), round2(y), round2(w), round2(h), h / 2),
      fill: BACKGROUND,
      stroke: ctx.node.solid(color),
      strokeWidth: 1,
      'data-drawsmith-piece': 'stroke',
    },
    ...lines(count, x + w / 2, y + (h - count.h) / 2, 'middle', ink, {
      'data-drawsmith-piece': 'caption',
    }),
  ];
}

/** The dashed stem under a lifeline's header, as long as layout made it
 *  (or the node says, or to the bottom of the drawing), ending in a cross
 *  when the lifeline is destroyed. */
function stemElements(
  ctx: Ctx,
  node: DiagramNode,
  box: Rect & { stem?: number },
  stroke: string,
  bottom: number
): SceneElement[] {
  const seq = ctx.theme.sequence;
  const x = round2(box.x + box.w / 2);
  const y1 = box.y + box.h;
  const length = box.stem ?? node.stem;
  const y2 = length !== undefined ? y1 + length : bottom;
  if (!(y2 > y1)) return [];
  grow(ctx.extent, { x, y: y1, w: 0, h: y2 - y1 });
  const out: SceneElement[] = [
    {
      type: 'line',
      x1: x,
      y1: round2(y1),
      x2: x,
      y2: round2(y2),
      stroke,
      strokeWidth: seq.stemWidth,
      strokeDasharray: seq.stemDash,
    },
  ];
  if (node.destroyAt !== undefined) {
    const d = seq.destroySize;
    out.push({
      type: 'path',
      d: `M${fmtPoint(x - d, y2 - d)} L${fmtPoint(x + d, y2 + d)} M${fmtPoint(x + d, y2 - d)} L${fmtPoint(x - d, y2 + d)}`,
      fill: 'none',
      stroke,
      strokeWidth: 2,
      strokeLinecap: 'round',
    });
    grow(ctx.extent, { x: x - d, y: y2 - d, w: 2 * d, h: 2 * d });
  }
  return out;
}

/**
 * The person figure of an actor whose icon set has no `user` glyph: a stick
 * figure centred at the top of the header, in the lifeline's colour, with
 * its name below (sizing keeps the room; see `../icons.ts`).
 */
function actorMark(
  ctx: Ctx,
  box: Rect,
  stroke: string,
  color: Color
): SceneElement[] {
  const seq = ctx.theme.sequence;
  const k = seq.actorHeight / 30;
  const cx = box.x + box.w / 2;
  const y = box.y + seq.actorGap;
  const p = (dx: number, dy: number): string =>
    fmtPoint(cx + dx * k, y + dy * k);
  const r = fmt(5 * k);
  return [
    {
      type: 'path',
      d: `M${p(0, 11)} L${p(0, 21)} M${p(-9, 14)} L${p(9, 14)} M${p(-8, 30)} L${p(0, 21)} L${p(8, 30)}`,
      fill: 'none',
      stroke,
      strokeWidth: seq.actorStrokeWidth,
      strokeLinecap: 'round',
      strokeLinejoin: 'round',
      'data-drawsmith-piece': 'stroke',
    },
    {
      type: 'path',
      d: `M${p(-5, 5.5)} A${r},${r} 0 1 1 ${p(5, 5.5)} A${r},${r} 0 1 1 ${p(-5, 5.5)} Z`,
      fill: ctx.node.soft(color),
      stroke,
      strokeWidth: seq.actorStrokeWidth,
      'data-drawsmith-piece': 'stroke',
    },
  ];
}

/**
 * A glyph drawn in a square of its size with its top-left corner at `x`,
 * `y`: its view box scaled to fit the square and centred in it, each path
 * written out again in canvas units. Stroked paths get round caps and
 * joins and a width scaled with the glyph; a path that keeps its own colour
 * (a vendor icon) is drawn in it, every other in `color`.
 */
function glyphElement(
  icon: NodeIcon,
  x: number,
  y: number,
  color: string
): SceneElement {
  const [vx, vy, vw, vh] = icon.glyph.viewBox;
  const k = icon.size / Math.max(vw, vh);
  const dx = x + (icon.size - vw * k) / 2 - vx * k;
  const dy = y + (icon.size - vh * k) / 2 - vy * k;
  const children: SceneElement[] = icon.glyph.paths.map(p => {
    const paint = p.color ?? color;
    const d = writePath(p.commands, k, dx, dy);
    if (p.paint === 'stroke')
      return {
        type: 'path',
        d,
        fill: 'none',
        stroke: paint,
        strokeWidth: round2(p.strokeWidth * k),
        strokeLinecap: 'round',
        strokeLinejoin: 'round',
      };
    return {
      type: 'path',
      d,
      fill: paint,
      ...(p.fillRule && { fillRule: p.fillRule }),
      stroke: 'none',
    };
  });
  return { type: 'g', className: 'drawsmith-icon', children };
}

/** Text with a backing in whatever is behind it, so a stem or a rule
 *  passing under it does not run through the letters. */
function backed(
  ctx: Ctx,
  block: TextBlock,
  x: number,
  top: number,
  anchor: SceneText['textAnchor'],
  fill: string
): SceneElement[] {
  /* `start` is the left end of left-to-right text and the right end of
     right-to-left text. */
  const leftEnd = anchor === (block.rtl ? 'end' : 'start');
  const left =
    anchor === 'middle' ? x - block.w / 2 : leftEnd ? x : x - block.w;
  const seq = ctx.theme.sequence;
  const pad = seq.labelPad;
  const visible = block.lines.some(l => l !== '');
  if (!visible) return [];
  const backing = behind(ctx, {
    x: left + block.w / 2,
    y: top + block.h / 2,
  });
  return [
    {
      type: 'path',
      d: rectPath(
        round2(left - pad),
        round2(top),
        round2(block.w + 2 * pad),
        round2(block.h),
        seq.labelRadius
      ),
      fill: backing,
      stroke: 'none',
    },
    ...lines(block, x, top, anchor, inkBehind(ctx, backing, fill)),
  ];
}

/** The physical side a right-to-left or left-to-right block is pinned to
 *  by `text-anchor`: the anchor that puts its `side` edge at x. */
function pin(
  side: 'left' | 'right',
  block: TextBlock
): SceneText['textAnchor'] {
  const ltrAnchor = side === 'left' ? 'start' : 'end';
  return block.rtl ? (ltrAnchor === 'start' ? 'end' : 'start') : ltrAnchor;
}

/**
 * A sequence fragment. With an operator: an outline over what it spans,
 * the operator in a tab sized from its text at the top-left corner (top
 * right when the node is aligned right), the guard beside the tab, and a
 * dashed rule with its label under it above each later section. With no
 * operator it is a highlighted band (Mermaid `rect`): its fill, an outline
 * only when it has a stroke width, painted beneath everything it covers.
 */
function fragmentDrawing(
  ctx: Ctx,
  node: DiagramNode,
  box: Rect & { sections?: number[] },
  text: NodeText,
  messageY: (index: number) => number | undefined
): NodeDrawing {
  const seq = ctx.theme.sequence;
  const style = node.style ?? {};
  const color: Color = style.color ?? ctx.theme.node.color;
  const stroke = ctx.node.solid(color);
  const sw = style.strokeWidth ?? ctx.theme.node.strokeWidth;
  const dash = outlineDash(ctx, style);
  const outline = (fill: string): SceneElement => ({
    type: 'path',
    d: rectPath(box.x, box.y, box.w, box.h, style.radius ?? 0),
    fill,
    stroke: sw > 0 ? stroke : 'none',
    ...(sw > 0 && { strokeWidth: sw }),
    ...(sw > 0 && dash && { strokeDasharray: dash }),
  });
  grow(ctx.extent, box);
  const band = text.label.lines.every(l => l === '');
  if (band) {
    const fill = style.fill
      ? ctx.node.solid(style.fill)
      : ctx.node.faint(color);
    const blend = nodeBlend(
      ctx,
      style,
      fill,
      style.fill,
      color,
      box,
      style.fill ? undefined : { color, tint: 'faint' },
      false
    );
    ctx.surfaces.push(
      fadedSurface(
        ctx,
        { rect: box, fill, ...(blend && { gradient: blend }) },
        style.opacity
      )
    );
    const item: SceneItem = {
      kind: 'node',
      id: node.id,
      part: 'band',
      ...atOpacity(style.opacity),
      ...cast(ctx, style.shadow, box),
      elements: blend ? [blend.element, outline(blend.paint)] : [outline(fill)],
    };
    return { item };
  }
  const right = style.align === 'right';
  const label = text.label;
  const tw = Math.min(box.w, label.w + 2 * seq.tabPadX + seq.tabCut);
  const th = Math.min(box.h, seq.tabHeight);
  const cut = Math.min(seq.tabCut, th / 2);
  const x0 = right ? box.x + box.w : box.x;
  const dir = right ? -1 : 1;
  const px = (dx: number): number => x0 + dir * dx;
  const tab =
    `M${fmtPoint(px(0), box.y)} L${fmtPoint(px(tw), box.y)} ` +
    `L${fmtPoint(px(tw), box.y + th - cut)} L${fmtPoint(px(tw - cut), box.y + th)} ` +
    `L${fmtPoint(px(0), box.y + th)} Z`;
  const fill = style.fill ? ctx.node.solid(style.fill) : ctx.node.soft(color);
  const fixed = fixedInk(ctx.node, ctx.theme, style.textColor, style.fill);
  const ink = style.textColor
    ? ctx.node.solid(style.textColor)
    : (fixed?.ink ?? INK);
  const elements: SceneElement[] = [
    outline('none'),
    {
      type: 'path',
      d: tab,
      fill,
      stroke: sw > 0 ? stroke : 'none',
      ...(sw > 0 && { strokeWidth: sw }),
      strokeLinejoin: 'round',
    },
    ...lines(
      label,
      px((tw - cut) / 2),
      box.y + (th - label.h) / 2,
      'middle',
      ink,
      undefined,
      textLook(ctx.node, style)
    ),
  ];
  const side = right ? 'right' : 'left';
  if (text.guard) {
    const g = text.guard;
    elements.push(
      ...backed(ctx, g, px(tw + 8), box.y + (th - g.h) / 2, pin(side, g), MUTED)
    );
  }
  (node.branches ?? []).forEach((b, i) => {
    const placed = box.sections?.[i];
    const at = messageY(b.at);
    if (placed === undefined && at === undefined) return;
    const prev = messageY(b.at - 1);
    const y = round2(
      placed ??
        Math.max(
          box.y + th + 4,
          Math.min(
            box.y + box.h - 4,
            prev !== undefined && at !== undefined && prev < at
              ? (prev + at) / 2
              : (at as number) - 16
          )
        )
    );
    elements.push({
      type: 'line',
      x1: round2(box.x),
      y1: y,
      x2: round2(box.x + box.w),
      y2: y,
      stroke,
      strokeWidth: 1,
      strokeDasharray: seq.sectionDash,
    });
    const l = text.branches?.[i];
    if (l) elements.push(...backed(ctx, l, px(8), y + 2, pin(side, l), MUTED));
  });
  return { item: nodePart(ctx, node, box, elements) };
}

/**
 * The scene of a document: what to draw, in paint order, from the document,
 * its measured text, and the geometry layout gave it.
 *
 * Every element is drawn from the box or path the geometry gives it, looked
 * up by id; an element the geometry leaves out, or that is hidden, is not
 * drawn. Labels use the line breaks made when the document was measured.
 */
export function buildScene(
  doc: DiagramDoc,
  measured: Measured,
  geometry: Geometry,
  options: BuildSceneOptions
): Scene {
  const scene = draw(doc, measured, geometry, options, undefined);
  const t = options.transformScene;
  const theme = options.theme ?? DEFAULT_THEME;
  const out = t
    ? applySceneTransform(scene, t, {
        doc,
        geometry,
        theme,
        partial: false,
      })
    : scene;
  const items = castShadows(out.items, theme);
  return items === out.items ? out : { ...out, items };
}

/**
 * The items of `buildScene` that draw the elements in `ids`, in paint
 * order: the same records the whole scene holds for them, built without
 * drawing anything else, for a view that redraws only what changed (an
 * editor moving a few nodes). Frames are always read, since what lies
 * behind a label decides its colours, but only the ones asked for are
 * returned.
 */
export function buildSceneItems(
  doc: DiagramDoc,
  measured: Measured,
  geometry: Geometry,
  ids: ReadonlySet<Id>,
  options: BuildSceneOptions
): SceneItem[] {
  const scene = draw(doc, measured, geometry, options, ids);
  const items = scene.items.filter(
    item => item.id !== undefined && ids.has(item.id)
  );
  const t = options.transformScene;
  const theme = options.theme ?? DEFAULT_THEME;
  return castShadows(
    t
      ? applySceneTransform({ ...scene, items }, t, {
          doc,
          geometry,
          theme,
          partial: true,
        }).items
      : items,
    theme
  );
}

/** The jumps of the lines of `doc` (as laid out) drawn among `shown`, the
 *  same whichever of them a scene is built for; undefined when no line
 *  jumps. */
function jumpsIn(
  doc: DiagramDoc,
  shown: ReadonlySet<Id>,
  paths: ReadonlyMap<Id, EdgePath>,
  theme: Theme
): Map<Id, LineJumps> | undefined {
  if (!jumpsWanted(doc, theme)) return undefined;
  return lineJumps(
    doc,
    doc.edges.filter(e => shown.has(e.id)),
    paths,
    theme
  );
}

/**
 * The line jumps `buildScene` draws for `doc` over `geometry`, by line:
 * what an editor that redraws only what changed compares to find the
 * lines whose jumps another line's move changed. Undefined when no line
 * jumps.
 * @internal
 */
export function sceneJumps(
  doc: DiagramDoc,
  geometry: Geometry,
  options: BuildSceneOptions
): Map<Id, LineJumps> | undefined {
  const laid = laidOutAs(doc, options);
  const theme = options.theme ?? DEFAULT_THEME;
  if (!jumpsWanted(laid, theme)) return undefined;
  return jumpsIn(
    laid,
    visibility(laid).edges,
    new Map(geometry.edges.map(p => [p.id, p])),
    theme
  );
}

/** Whether drawing the elements `want` of `doc` needs what the canvas's
 *  regions and a mind map's look say: on a canvas laid out as a mind map,
 *  or when one of them is a group, lies in one, or is a line with an end
 *  that does. */
function lookWanted(
  doc: DiagramDoc,
  want: ReadonlySet<Id>,
  nodes: ReadonlyMap<Id, DiagramNode>,
  kinds: Kinds
): boolean {
  if (
    doc.kind === 'mindmap' ||
    layoutOf(doc) === 'radial' ||
    branching(kinds, doc.kind)
  )
    return true;
  if (!doc.groups?.length) return false;
  const held = (id: Id): boolean => {
    const n = nodes.get(id);
    return !n || n.group !== undefined;
  };
  const edges = new Map<Id, DiagramEdge>();
  for (const id of want) {
    if (nodes.has(id)) {
      if (held(id)) return true;
      continue;
    }
    if (edges.size === 0) for (const e of doc.edges) edges.set(e.id, e);
    const e = edges.get(id);
    if (!e || held(e.from) || held(e.to)) return true;
  }
  return false;
}

function draw(
  given: DiagramDoc,
  measured: Measured,
  geometry: Geometry,
  options: BuildSceneOptions,
  want: ReadonlySet<Id> | undefined
): Scene {
  const doc = laidOutAs(given, options);
  const theme = options.theme ?? DEFAULT_THEME;
  const vis = visibility(doc);
  const nodesById = new Map<Id, DiagramNode>();
  for (const n of doc.nodes) if (!nodesById.has(n.id)) nodesById.set(n.id, n);
  // Items wanted that no group holds take nothing from a mind map's look,
  // on a canvas that is not one, so a free node moved beside many maps
  // does not read them.
  const looks = !want || lookWanted(doc, want, nodesById, options.kinds);
  const branches = looks
    ? branchColors(doc, options.kinds)
    : { colors: new Map<Id, Color>(), lines: undefined };
  const ctx: Ctx = {
    doc,
    theme,
    // The theme's corners reach the outlines here; a host hands layout and
    // routing the same `withCorners` registry, so all of them agree.
    shapes: withCorners(registryOf(options.shapes), theme.node.radii),
    node: colors(theme, theme.node.color),
    edge: colors(theme, theme.node.color),
    frame: colors(theme, theme.frame.color),
    fonts: theme.fonts,
    surfaces: [],
    mixedInk: new Map(),
    background: BACKGROUND,
    nodes: nodesById,
    branch: branches.colors,
    branchLines: branches.lines,
    mind: looks ? mindDrawing(doc, options.kinds) : undefined,
    parents: doc.nodes.some(n => n.collapsed) ? docTree(doc).parent : undefined,
    boxes: new Map(geometry.nodes.map(b => [b.id, b])),
    extent: {
      x0: Number.POSITIVE_INFINITY,
      y0: Number.POSITIVE_INFINITY,
      x1: Number.NEGATIVE_INFINITY,
      y1: Number.NEGATIVE_INFINITY,
    },
  };
  if (doc.background) ctx.background = ctx.node.solid(doc.background);
  if (geometry.bounds.w > 0 || geometry.bounds.h > 0)
    grow(ctx.extent, geometry.bounds);

  const nodeBoxes = new Map(geometry.nodes.map(b => [b.id, b]));
  const groupBoxes = new Map(geometry.groups.map(b => [b.id, b]));
  const edgePaths = new Map(geometry.edges.map(p => [p.id, p]));
  const nodeTexts = new Map(measured.nodes.map(t => [t.id, t]));
  const edgeTexts = new Map(measured.edges.map(t => [t.id, t]));
  const groupTexts = new Map(measured.groups.map(t => [t.id, t]));

  /* Message rows, by message index, for fragments drawn without the rules
     layout placed. */
  const messageRows: (number | undefined)[] = [];
  for (const e of doc.edges)
    if (e.variant === 'message')
      messageRows.push(edgePaths.get(e.id)?.points[0]?.y);
  const messageY = (index: number): number | undefined => messageRows[index];
  const bottom =
    geometry.bounds.w > 0 || geometry.bounds.h > 0
      ? geometry.bounds.y + geometry.bounds.h
      : 0;
  /* A stem with no length of its own runs to the bottom of its region's
     drawing, in a document with regions, or of the whole drawing. */
  const regionBottom = new Map<Id, number>();
  if (geometry.regions?.length && looks) {
    const plan = regionsOf(doc);
    for (const r of geometry.regions)
      for (const n of plan.byId.get(r.id)?.nodes ?? [])
        regionBottom.set(n.id, r.y + r.h);
  }
  const bottomOf = (id: Id): number => regionBottom.get(id) ?? bottom;

  const rails = railsOf({
    doc,
    boxes: new Map<Id, Rect>([...nodeBoxes, ...groupBoxes]),
    frames: vis.frames,
    titles: new Map(
      measured.groups.flatMap(t =>
        t.title && vis.frames.has(t.id) ? [[t.id, t.title] as const] : []
      )
    ),
    titleInset: theme.frame.titleInset,
  });
  const items: SceneItem[] = [];
  const titles: SceneItem[] = [];
  const done = new Set<Id>();
  let backdropCount = 0;
  /* Frames and backdrops, in the order they are painted. A backdrop is a
     backing for what lies over it, so, as a band, it is drawn even when
     only other items are wanted. */
  for (const b of beneathEdges(doc, vis, backdropIds(doc))) {
    if (b.kind === 'node') {
      const n = b.node;
      const box = nodeBoxes.get(n.id);
      if (!box || !vis.nodes.has(n.id) || done.has(n.id)) continue;
      done.add(n.id);
      const text = nodeTexts.get(n.id);
      items.push(nodeItem(ctx, n, box, text, messageY, bottomOf(n.id)).item);
      ctx.surfaces.push(...backdropSurfaces(ctx, n, box, text));
      backdropCount++;
      continue;
    }
    const g = b.group;
    if (done.has(g.id)) continue;
    const box = groupBoxes.get(g.id);
    if (box) {
      done.add(g.id);
      if (vis.frames.has(g.id)) {
        const [frame, title] = frameItem(ctx, g, box, groupTexts.get(g.id));
        items.push(frame);
        if (title) titles.push(title);
      } else if (vis.collapsed.has(g.id))
        items.push(collapsedItem(ctx, g, box, groupTexts.get(g.id)));
    }
    // A group not drawn has no box and may still have a rail.
    const rail = rails.get(g.id);
    if (rail && !vis.collapsed.has(g.id)) {
      done.add(g.id);
      items.push(railItem(ctx, g, rail));
    }
  }

  /* Nodes are drawn before edges are built, so a message label's backing
     knows the band behind it; they are painted after them. */ const bands: SceneItem[] =
    [];
  const stems: SceneItem[] = [];
  /* Activation bars are painted over the message lines and beneath every
     word, so a guard, a section label or a note over a bar sits on its
     backing rather than being cut by it. */
  const bars: SceneItem[] = [];
  const nodeItems: SceneItem[] = [];
  for (const n of doc.nodes) {
    const box = nodeBoxes.get(n.id);
    if (!box || !vis.nodes.has(n.id) || done.has(n.id)) continue;
    // A highlighted band is a backing for what lies over it, so it is
    // drawn even when only other items are wanted.
    if (want && !want.has(n.id) && !isFragment(ctx, n, nodeTexts.get(n.id)))
      continue;
    done.add(n.id);
    const drawn = nodeItem(
      ctx,
      n,
      box,
      nodeTexts.get(n.id),
      messageY,
      bottomOf(n.id)
    );
    (drawn.item.part === 'band'
      ? bands
      : isActivationBar(n, nodesById)
        ? bars
        : nodeItems
    ).push(drawn.item);
    if (drawn.under) stems.push(drawn.under);
  }

  const edgeLines: SceneItem[] = [];
  const edgeLabels: SceneItem[] = [];
  const jumps = jumpsIn(doc, vis.edges, edgePaths, theme);
  for (const e of doc.edges) {
    const path = edgePaths.get(e.id);
    if (!path || !vis.edges.has(e.id) || done.has(e.id)) continue;
    if (want && !want.has(e.id)) continue;
    done.add(e.id);
    const [line, label] = edgeItems(
      ctx,
      e,
      path,
      edgeTexts.get(e.id),
      id =>
        nodesById.get(id)?.style?.color ??
        (nodesById.has(id) ? theme.node.color : undefined),
      jumps?.get(e.id)
    );
    if (line) edgeLines.push(line);
    if (label) edgeLabels.push(label);
  }

  const pad = theme.canvasPadding;
  const e = ctx.extent;
  const viewBox: Rect = Number.isFinite(e.x0)
    ? {
        x: round2(Math.floor(e.x0 - pad)),
        y: round2(Math.floor(e.y0 - pad)),
        w: round2(Math.ceil(e.x1 - e.x0 + 2 * pad)),
        h: round2(Math.ceil(e.y1 - e.y0 + 2 * pad)),
      }
    : { x: 0, y: 0, w: 2 * pad, h: 2 * pad };
  const background: SceneItem = {
    kind: 'background',
    part: 'background',
    elements: [
      {
        type: 'path',
        d: rectPath(viewBox.x, viewBox.y, viewBox.w, viewBox.h, 0),
        fill: ctx.background,
        stroke: 'none',
      },
    ],
  };
  const nodeCount = nodeItems.length + bars.length + backdropCount;
  const edgeCount = edgeLines.length;
  return {
    viewBox,
    title: KIND_TITLES[titleKind(doc)] ?? 'Diagram',
    description: `${nodeCount} ${nodeCount === 1 ? 'node' : 'nodes'} and ${edgeCount} ${edgeCount === 1 ? 'connection' : 'connections'}`,
    items: [
      background,
      ...items,
      ...bands,
      ...stems,
      ...edgeLines,
      ...bars,
      ...titles,
      ...edgeLabels,
      ...nodeItems,
    ],
  };
}
