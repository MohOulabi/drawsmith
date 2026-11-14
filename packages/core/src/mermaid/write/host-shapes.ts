/**
 * A host's own shapes, before a writer sees the document: each node of a
 * `custom:` shape is written as the built-in its definition names as its
 * stand-in (a rectangle without one, or without the definition), what
 * Mermaid cannot carry of it is said in one `stand-in` warning per shape,
 * and the shape's name is handed to the writer as the class that carries
 * it, which the product's own reader turns back into the shape.
 */
import type { BuiltinShape, DiagramDoc, DiagramNode } from '../../model';
import type { ShapeDefinition } from '../../shapes/types';
import type { HostShapeLoss, Notes } from './common';

/* Nothing here is imported from the model's values or the reader: this
   entry shares no code with `@drawsmith/core/mermaid`. */

/** The four sides, which a port may name besides a shape's own points. */
const SIDE_NAMES: readonly string[] = ['top', 'right', 'bottom', 'left'];

/** Each character of a host shape's name a class cannot hold, written as
 *  `_` and a letter (`host-class.ts` reads it back). */
const ESCAPES: Readonly<Record<string, string>> = {
  _: '__',
  '.': '_d',
  ':': '_c',
  '/': '_s',
};

/** The class that carries the host's shape `name` (`custom:<name>`):
 *  `drawsmith-custom-` and the rest of the name, escaped. */
export function classOfHostShape(name: string): string {
  let out = 'drawsmith-custom-';
  for (const c of name.slice('custom:'.length)) out += ESCAPES[c] ?? c;
  return out;
}

/** The document as the writer writes it, and the class of each node that
 *  carries a host's shape, by node id. */
export interface HostShapesWritten {
  doc: DiagramDoc;
  classes: ReadonlyMap<string, string>;
}

/** Whether a port names one of a shape's own points, not a side. */
function named(port: string | undefined): boolean {
  return port !== undefined && !SIDE_NAMES.includes(port);
}

/** The built-in a definition stands in as: its own `standIn`, else a
 *  rectangle. A list whose stand-in is not a built-in is refused by every
 *  consumer that draws; written here, such a name is a shape the writer
 *  does not know, which it writes as a box and says so. */
function standInOf(definition: ShapeDefinition | undefined): BuiltinShape {
  const s = definition?.standIn;
  return typeof s === 'string' && !s.startsWith('custom:') ? s : 'rect';
}

/**
 * Writes each host shape of `doc` as its stand-in, reporting what is lost.
 * `carried` says whether the type being written holds a class, so whether
 * the shape's name survives. A node's settings under `meta` and the named
 * ports its lines end at are taken off here and said in the shape's
 * warning, so the writers do not say them a second time.
 */
export function writeHostShapes(
  doc: DiagramDoc,
  shapes: readonly ShapeDefinition[] | undefined,
  type: string,
  carried: boolean,
  notes: Notes
): HostShapesWritten {
  const hosts = doc.nodes.filter(n => n.shape?.startsWith('custom:'));
  if (!hosts.length) return { doc, classes: new Map() };
  const definitions = new Map<string, ShapeDefinition>();
  if (Array.isArray(shapes))
    for (const d of shapes)
      if (d && typeof d.name === 'string' && !definitions.has(d.name))
        definitions.set(d.name, d);

  const hostIds = new Set(hosts.map(n => n.id));
  const portsAt = new Set<string>();
  for (const e of doc.edges) {
    if (named(e.fromPort) && hostIds.has(e.from)) portsAt.add(e.from);
    if (named(e.toPort) && hostIds.has(e.to)) portsAt.add(e.to);
  }

  const losses = new Map<string, HostShapeLoss>();
  const classes = new Map<string, string>();
  const nodes = doc.nodes.map((n): DiagramNode => {
    if (!hostIds.has(n.id)) return n;
    const shape = n.shape as string;
    let loss = losses.get(shape);
    if (!loss) {
      loss = {
        shape,
        standIn: standInOf(definitions.get(shape)),
        nodes: [],
        settings: [],
        ports: [],
        named: carried,
      };
      losses.set(shape, loss);
    }
    loss.nodes.push(n.id);
    if (n.meta !== undefined && Object.keys(n.meta).length)
      loss.settings.push(n.id);
    if (portsAt.has(n.id)) loss.ports.push(n.id);
    if (carried) classes.set(n.id, classOfHostShape(shape));
    const { meta: _meta, ...rest } = n;
    return loss.standIn === 'rect'
      ? (({ shape: _shape, ...plain }) => plain)(rest)
      : { ...rest, shape: loss.standIn };
  });
  const edges = doc.edges.map(e => {
    const from = named(e.fromPort) && hostIds.has(e.from);
    const to = named(e.toPort) && hostIds.has(e.to);
    if (!from && !to) return e;
    const out = { ...e };
    if (from) delete out.fromPort;
    if (to) delete out.toPort;
    return out;
  });

  for (const loss of losses.values()) {
    const count = loss.nodes.length;
    const list = (ids: string[]): string =>
      `${ids.length} node${ids.length === 1 ? '' : 's'} (${ids
        .slice(0, 3)
        .map(id => `"${id}"`)
        .join(', ')}${ids.length > 3 ? ', …' : ''})`;
    const lost = [
      loss.settings.length
        ? `the host's settings (meta) on ${list(loss.settings)}`
        : '',
      loss.ports.length
        ? `the shape's own connection points, which lines use on ${list(loss.ports)}`
        : '',
    ].filter(Boolean);
    const name = classes.get(loss.nodes[0] as string);
    notes.add(
      'stand-in',
      `"${loss.shape}" is a shape of the host's own, which Mermaid cannot draw: its ${count === 1 ? 'node is' : `${count} nodes are`} written as ${loss.standIn} (first "${loss.nodes[0]}")` +
        (name !== undefined
          ? `, with the class "${name}", which Drawsmith reads back as the shape.`
          : `, and a ${type} diagram has no classes, so the shape's name is not kept either.`) +
        (lost.length ? ` Not carried: ${lost.join('; ')}.` : ''),
      loss.nodes[0],
      `stand-in ${loss.shape}`,
      loss
    );
  }
  return { doc: { ...doc, nodes, edges }, classes };
}

/** The ids of `classes` gathered by class, each class in the order its
 *  first node comes, each list in document order. */
export function byClass(
  classes: ReadonlyMap<string, string>
): [string, string[]][] {
  const out = new Map<string, string[]>();
  for (const [id, cls] of classes) {
    const list = out.get(cls) ?? [];
    list.push(id);
    out.set(cls, list);
  }
  return [...out];
}
