/**
 * The tables that turn draw.io's style values into the document's: shapes,
 * arrowheads and line routing. Each is one list of rows that reads both
 * ways: a reader looks a draw.io name up; a writer of draw.io files can
 * take, for each built-in, the first row that maps it exactly. The guide's
 * table of what is carried is held to these rows by a test.
 */
import type {
  ArrowHead,
  BuiltinShape,
  EdgeJumps,
  Routing,
} from '../model/types';

/** How closely the document draws what draw.io draws: the same thing, or
 *  the nearest thing it has, which the import reports. */
export type DrawioFit = 'exact' | 'approximate';

/** What a draw.io vertex becomes: a built-in shape; `frame`, a group drawn
 *  as a titled frame; `text`, a label with no box (a rectangle with no
 *  outline and no fill); or `image`, a plain rectangle in place of a
 *  picture, which the import reports. */
export type DrawioTarget = BuiltinShape | 'frame' | 'text' | 'image';

/** One row of the shape table. */
export interface DrawioShapeRow {
  /** The draw.io name, as a `shape=` value or a style name at the start of
   *  a style (`ellipse`, `rhombus`), in the case draw.io writes it. */
  readonly drawio: string;
  /** What it becomes. */
  readonly to: DrawioTarget;
  readonly fit: DrawioFit;
  /** The row applies only with `rounded=1`. */
  readonly rounded?: true;
}

const exact = (drawio: string, to: DrawioTarget): DrawioShapeRow => ({
  drawio,
  to,
  fit: 'exact',
});
const near = (drawio: string, to: DrawioTarget): DrawioShapeRow => ({
  drawio,
  to,
  fit: 'approximate',
});

/**
 * draw.io's shapes and the built-in each is drawn as. A name not in it is
 * drawn as a rectangle with an `unknown-shape` warning naming the style.
 * The rows for a rounded rectangle come before the plain one, so a writer
 * reading the table for `round` finds `rounded=1`.
 */
export const DRAWIO_SHAPES: readonly DrawioShapeRow[] = [
  // Basic shapes.
  { drawio: 'rectangle', to: 'round', fit: 'exact', rounded: true },
  exact('rectangle', 'rect'),
  exact('label', 'rect'),
  exact('ellipse', 'ellipse'),
  near('doubleEllipse', 'circle'),
  exact('rhombus', 'diamond'),
  exact('hexagon', 'hexagon'),
  exact('parallelogram', 'parallelogram'),
  exact('cylinder3', 'cylinder'),
  exact('cylinder', 'cylinder'),
  near('datastore', 'cylinder'),
  exact('document', 'document'),
  exact('cloud', 'cloud'),
  exact('note', 'note'),
  exact('text', 'text'),
  exact('swimlane', 'frame'),
  exact('process', 'predefined'),
  exact('step', 'step'),
  exact('card', 'card'),
  exact('tape', 'tape'),
  exact('cube', 'cube'),
  exact('trapezoid', 'trapezoid'),
  exact('triangle', 'triangle'),
  exact('cross', 'cross'),
  near('singleArrow', 'arrowRight'),
  near('doubleArrow', 'arrowBi'),
  exact('callout', 'callout'),
  exact('offPageConnector', 'offPage'),
  exact('dataStorage', 'storedData'),
  exact('internalStorage', 'internalStorage'),
  exact('manualInput', 'manualInput'),
  exact('delay', 'delay'),
  exact('display', 'display'),
  exact('orEllipse', 'or'),
  exact('sumEllipse', 'summing'),
  near('xor', 'summing'),
  exact('collate', 'hourglass'),
  near('sortShape', 'diamond'),
  near('loopLimit', 'rect'),
  near('curlyBracket', 'note'),
  near('line', 'bar'),
  near('waypoint', 'rect'),
  near('partialRectangle', 'rect'),
  near('image', 'image'),
  near('icon', 'image'),
  // Flowchart shapes.
  exact('mxgraph.flowchart.terminator', 'stadium'),
  exact('mxgraph.flowchart.process', 'rect'),
  exact('mxgraph.flowchart.decision', 'diamond'),
  exact('mxgraph.flowchart.data', 'parallelogram'),
  exact('mxgraph.flowchart.document', 'document'),
  exact('mxgraph.flowchart.multi-document', 'multiDoc'),
  exact('mxgraph.flowchart.predefined_process', 'predefined'),
  exact('mxgraph.flowchart.stored_data', 'storedData'),
  exact('mxgraph.flowchart.internal_storage', 'internalStorage'),
  exact('mxgraph.flowchart.manual_input', 'manualInput'),
  exact('mxgraph.flowchart.manual_operation', 'manualOp'),
  exact('mxgraph.flowchart.delay', 'delay'),
  exact('mxgraph.flowchart.display', 'display'),
  exact('mxgraph.flowchart.preparation', 'hexagon'),
  exact('mxgraph.flowchart.off-page_reference', 'offPage'),
  exact('mxgraph.flowchart.on-page_reference', 'circle'),
  exact('mxgraph.flowchart.merge_or_storage', 'merge'),
  exact('mxgraph.flowchart.extract_or_measurement', 'triangle'),
  exact('mxgraph.flowchart.collate', 'hourglass'),
  exact('mxgraph.flowchart.or', 'or'),
  exact('mxgraph.flowchart.summing_function', 'summing'),
  exact('mxgraph.flowchart.card', 'card'),
  exact('mxgraph.flowchart.paper_tape', 'tape'),
  exact('mxgraph.flowchart.database', 'cylinder'),
  exact('mxgraph.flowchart.direct_data', 'queue'),
  near('mxgraph.flowchart.sort', 'diamond'),
  near('mxgraph.flowchart.sequential_data', 'circle'),
  near('mxgraph.flowchart.loop_limit', 'rect'),
  near('mxgraph.flowchart.start_1', 'stadium'),
  near('mxgraph.flowchart.start_2', 'ellipse'),
  near('mxgraph.flowchart.annotation_1', 'note'),
  near('mxgraph.flowchart.annotation_2', 'note'),
  near('mxgraph.flowchart.transfer', 'arrowRight'),
  // UML and entity shapes.
  near('umlActor', 'icon'),
  near('actor', 'icon'),
  exact('folder', 'package'),
  exact('component', 'component'),
  near('module', 'component'),
  near('lollipop', 'lollipop'),
  near('providedRequiredInterface', 'lollipop'),
  near('requiredInterface', 'socket'),
  exact('umlBoundary', 'boundary'),
  exact('umlControl', 'control'),
  exact('umlEntity', 'entityCircle'),
  near('umlFrame', 'fragment'),
  near('umlLifeline', 'rect'),
  near('startState', 'circle'),
  exact('endState', 'final'),
  exact('mxgraph.basic.star', 'star'),
];

let shapeIndex: Map<string, DrawioShapeRow[]> | undefined;

/** The row for a draw.io shape name, any case, taking `rounded` into
 *  account; undefined when the table does not know the name. */
export function shapeRow(
  name: string,
  rounded: boolean
): DrawioShapeRow | undefined {
  if (!shapeIndex) {
    shapeIndex = new Map();
    for (const row of DRAWIO_SHAPES) {
      const key = row.drawio.toLowerCase();
      const list = shapeIndex.get(key);
      if (list) list.push(row);
      else shapeIndex.set(key, [row]);
    }
  }
  const rows = shapeIndex.get(name.toLowerCase());
  return rows?.find(r => (r.rounded === true) === rounded) ?? rows?.[0];
}

/** Whether a name is in the shape table, any case. */
export function isShapeName(name: string): boolean {
  return shapeRow(name, false) !== undefined;
}

/** One row of the arrowhead table: draw.io's `endArrow` or `startArrow`
 *  value, and the head drawn when it is filled (`endFill` or `startFill`,
 *  1 unless written 0) and when it is not. */
export interface DrawioHeadRow {
  readonly drawio: string;
  readonly filled: ArrowHead;
  readonly hollow: ArrowHead;
  readonly fit: DrawioFit;
}

const head = (
  drawio: string,
  filled: ArrowHead,
  hollow: ArrowHead,
  fit: DrawioFit = 'exact'
): DrawioHeadRow => ({ drawio, filled, hollow, fit });

/** draw.io's arrowheads and the built-in head each is drawn as. */
export const DRAWIO_HEADS: readonly DrawioHeadRow[] = [
  head('none', 'none', 'none'),
  head('classic', 'solid', 'triangle'),
  head('block', 'solid', 'triangle'),
  head('classicThin', 'solid', 'triangle', 'approximate'),
  head('blockThin', 'solid', 'triangle', 'approximate'),
  head('open', 'open', 'open'),
  head('openThin', 'open', 'open', 'approximate'),
  head('async', 'open', 'open', 'approximate'),
  head('openAsync', 'open', 'open', 'approximate'),
  head('diamond', 'diamondFilled', 'diamond'),
  head('diamondThin', 'diamondFilled', 'diamond', 'approximate'),
  head('oval', 'dot', 'circle'),
  head('circle', 'dot', 'circle', 'approximate'),
  head('circlePlus', 'circle', 'circle', 'approximate'),
  head('halfCircle', 'lollipop', 'lollipop', 'approximate'),
  head('cross', 'cross', 'cross'),
  head('dash', 'bar', 'bar'),
  head('box', 'bar', 'bar', 'approximate'),
  head('ERmandOne', 'one', 'one'),
  head('ERone', 'one', 'one', 'approximate'),
  head('ERoneToMany', 'oneOrMany', 'oneOrMany'),
  head('ERzeroToOne', 'zeroOrOne', 'zeroOrOne'),
  head('ERzeroToMany', 'zeroOrMany', 'zeroOrMany'),
  head('ERmany', 'oneOrMany', 'oneOrMany', 'approximate'),
];

/** The row for an arrowhead name, any case. */
export function headRow(name: string): DrawioHeadRow | undefined {
  const key = name.toLowerCase();
  return DRAWIO_HEADS.find(r => r.drawio.toLowerCase() === key);
}

/** One row of the routing table: an `edgeStyle` value, and how the line is
 *  drawn. `curved=1` makes any of them `curved`. */
export interface DrawioRoutingRow {
  readonly drawio: string;
  readonly routing: Routing;
  readonly fit: DrawioFit;
}

/** draw.io's edge styles and the routing each is drawn with. An absent
 *  `edgeStyle`, or `none`, is a straight line through the bends. */
export const DRAWIO_ROUTINGS: readonly DrawioRoutingRow[] = [
  { drawio: 'none', routing: 'straight', fit: 'exact' },
  { drawio: 'orthogonalEdgeStyle', routing: 'orthogonal', fit: 'exact' },
  { drawio: 'elbowEdgeStyle', routing: 'orthogonal', fit: 'exact' },
  { drawio: 'segmentEdgeStyle', routing: 'orthogonal', fit: 'exact' },
  { drawio: 'sideToSideEdgeStyle', routing: 'orthogonal', fit: 'exact' },
  { drawio: 'topToBottomEdgeStyle', routing: 'orthogonal', fit: 'exact' },
  {
    drawio: 'entityRelationEdgeStyle',
    routing: 'orthogonal',
    fit: 'approximate',
  },
  { drawio: 'isometricEdgeStyle', routing: 'orthogonal', fit: 'approximate' },
  { drawio: 'loopEdgeStyle', routing: 'orthogonal', fit: 'approximate' },
];

/** The row for an `edgeStyle` value, any case. */
export function routingRow(name: string): DrawioRoutingRow | undefined {
  const key = name.toLowerCase();
  return DRAWIO_ROUTINGS.find(r => r.drawio.toLowerCase() === key);
}

/** For a writer of draw.io files: the built-ins no row maps exactly, and
 *  the draw.io name each is written as, whose row reads back as the
 *  nearest thing. A built-in in neither is written as a rectangle. */
export const DRAWIO_NEAREST: Readonly<Partial<Record<BuiltinShape, string>>> = {
  icon: 'umlActor',
  lifeline: 'umlLifeline',
  fragment: 'umlFrame',
  bar: 'line',
  initial: 'startState',
  lollipop: 'lollipop',
  socket: 'requiredInterface',
  arrowRight: 'singleArrow',
  arrowLeft: 'singleArrow',
  arrowBi: 'doubleArrow',
};

/** The style a writer starts a vertex of each draw.io name with, where
 *  `shape=<name>` alone would not draw it as draw.io's own library does:
 *  a style name draw.io keeps for it, or the outline lines attach to. */
export const DRAWIO_STYLE_STARTS: Readonly<Record<string, string>> = {
  rectangle: '',
  ellipse: 'ellipse',
  rhombus: 'rhombus',
  triangle: 'triangle',
  text: 'text;strokeColor=none;fillColor=none',
  line: 'line',
  hexagon: 'shape=hexagon;perimeter=hexagonPerimeter2',
  parallelogram: 'shape=parallelogram;perimeter=parallelogramPerimeter',
  trapezoid: 'shape=trapezoid;perimeter=trapezoidPerimeter',
  step: 'shape=step;perimeter=stepPerimeter',
  callout: 'shape=callout;perimeter=calloutPerimeter',
  cloud: 'ellipse;shape=cloud',
  cylinder3: 'shape=cylinder3;boundedLbl=1;backgroundOutline=1',
  orEllipse: 'ellipse;shape=orEllipse;perimeter=ellipsePerimeter',
  sumEllipse: 'ellipse;shape=sumEllipse;perimeter=ellipsePerimeter',
  endState: 'ellipse;shape=endState',
  startState: 'ellipse;shape=startState',
  umlEntity: 'ellipse;shape=umlEntity',
  umlControl: 'ellipse;shape=umlControl',
  umlActor:
    'shape=umlActor;verticalLabelPosition=bottom;verticalAlign=top;outlineConnect=0',
  umlLifeline: 'shape=umlLifeline;perimeter=lifelinePerimeter;container=0',
  'mxgraph.flowchart.on-page_reference':
    'shape=mxgraph.flowchart.on-page_reference;perimeter=ellipsePerimeter',
};

/** How a writer writes one built-in: the row it takes, which reads back
 *  as the built-in when the fit is exact, and the start of its style. */
export interface DrawioWriteShape {
  readonly row: DrawioShapeRow;
  readonly fit: DrawioFit;
  readonly style: string;
}

const RECTANGLE = DRAWIO_SHAPES[1] as DrawioShapeRow;

/** The way a writer writes a built-in: the first exact row that names it,
 *  else the row of its nearest draw.io name, else a rectangle. */
export function writeShape(shape: BuiltinShape): DrawioWriteShape {
  const exactRow = DRAWIO_SHAPES.find(r => r.fit === 'exact' && r.to === shape);
  const nearName = DRAWIO_NEAREST[shape];
  const row =
    exactRow ??
    (nearName === undefined
      ? undefined
      : DRAWIO_SHAPES.find(r => r.drawio === nearName)) ??
    RECTANGLE;
  const start = DRAWIO_STYLE_STARTS[row.drawio] ?? `shape=${row.drawio}`;
  const rounded =
    row.drawio === 'rectangle' ? (row.rounded ? 'rounded=1' : 'rounded=0') : '';
  return {
    row,
    fit: exactRow ? 'exact' : 'approximate',
    style: [start, rounded].filter(Boolean).join(';'),
  };
}

/** How a writer writes one arrowhead: the draw.io name and whether it is
 *  filled, from the first exact row that draws it, else the first row. */
export interface DrawioWriteHead {
  readonly drawio: string;
  readonly filled: boolean;
  readonly fit: DrawioFit;
}

/** The way a writer writes an arrowhead, undefined for one no row draws. */
export function writeHead(head: ArrowHead): DrawioWriteHead | undefined {
  for (const fit of ['exact', 'approximate'] as const)
    for (const row of DRAWIO_HEADS) {
      if (row.fit !== fit) continue;
      if (row.filled === head) return { drawio: row.drawio, filled: true, fit };
      if (row.hollow === head)
        return { drawio: row.drawio, filled: false, fit };
    }
  return undefined;
}

/** The `edgeStyle` a writer writes for a routing, from the first exact
 *  row; undefined for `curved`, which draw.io says as `curved=1`. */
export function writeRouting(routing: Routing): string | undefined {
  return DRAWIO_ROUTINGS.find(r => r.fit === 'exact' && r.routing === routing)
    ?.drawio;
}

/** The `dashPattern` a dotted line or outline is written with, in
 *  draw.io's units of the line's width: dots one width long, two apart,
 *  as the default theme draws them. The reader takes any pattern of dots
 *  back as dotted. */
export const DRAWIO_DOT = '1 2';

/** One row of the line jump table: a `jumpStyle` value, and how a line
 *  with it is drawn where it crosses a line before it. */
export interface DrawioJumpRow {
  readonly drawio: string;
  readonly jumps: EdgeJumps;
  readonly fit: DrawioFit;
}

/** draw.io's line jumps and the jumps each is drawn with. Any other
 *  value is drawn as an arc, and so is `sharp`, which the reader names
 *  in a `style-dropped` warning. */
export const DRAWIO_JUMPS: readonly DrawioJumpRow[] = [
  { drawio: 'none', jumps: 'none', fit: 'exact' },
  { drawio: 'arc', jumps: 'arc', fit: 'exact' },
  { drawio: 'gap', jumps: 'gap', fit: 'exact' },
  { drawio: 'sharp', jumps: 'arc', fit: 'approximate' },
];

/** The `jumpStyle` a writer writes for a line's jumps, from the first
 *  exact row. */
export function writeJump(jumps: EdgeJumps): string | undefined {
  return DRAWIO_JUMPS.find(r => r.fit === 'exact' && r.jumps === jumps)?.drawio;
}

/** The `jumpSize` the default theme draws jumps at, which the reader
 *  takes without a word; any other is named in a `style-dropped`
 *  warning, since a document draws jumps at its theme's size. */
export const DRAWIO_JUMP_SIZE = 10;
