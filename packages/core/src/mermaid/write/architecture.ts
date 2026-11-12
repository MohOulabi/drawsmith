/**
 * A network document as Mermaid's `architecture-beta`, when it has the form
 * that type needs: services (boxes or icon nodes) and junctions (small
 * unlabelled circles), and edges that name the side they leave and enter
 * by. Anything else is written as a flowchart.
 */
import type { DiagramDoc, DiagramNode, Side } from '../../model/types';
import {
  docFields,
  edgeFields,
  escapeText,
  groupFields,
  groupTree,
  Ids,
  Lines,
  type Notes,
  nodeFields,
  quoted,
} from './common';

const SIDES: Record<Side, string> = {
  left: 'L',
  right: 'R',
  top: 'T',
  bottom: 'B',
};
/** The longest title written; see `label` below. */
const MAX_TITLE = 1_000;
/** Size of a junction, as the import writes one. */
const JUNCTION = 16;

function isArchId(id: string): boolean {
  return (
    /^[^\s()[\]{}:]+$/.test(id) && !/^(group|service|junction|in)$/.test(id)
  );
}

function isJunction(n: DiagramNode): boolean {
  return n.shape === 'circle' && !n.label;
}

/** Whether `doc` can be written as an architecture diagram. */
export function fitsArchitecture(doc: DiagramDoc): boolean {
  const nodes = new Map(doc.nodes.map(n => [n.id, n]));
  const groups = new Set((doc.groups ?? []).map(g => g.id));
  if (
    !doc.nodes.every(
      n =>
        isJunction(n) ||
        (n.shape === 'icon' && n.icon !== undefined) ||
        ((n.shape === undefined || n.shape === 'rect') &&
          n.icon === undefined &&
          !n.compartments)
    )
  )
    return false;
  return doc.edges.every(e => {
    const end = (id: string, port: string | undefined): boolean =>
      nodes.has(id)
        ? port !== undefined && port in SIDES
        : groups.has(id) &&
          doc.nodes.some(n => n.group === id && !isJunction(n));
    return (
      e.variant !== 'message' && end(e.from, e.fromPort) && end(e.to, e.toPort)
    );
  });
}

export function writeArchitecture(doc: DiagramDoc, notes: Notes): string {
  docFields(doc, notes);
  if (doc.direction !== undefined) notes.dropped('A direction');
  const out = new Lines();
  const ids = new Ids(notes, isArchId);
  const groups = doc.groups ?? [];
  for (const x of [...doc.nodes, ...groups])
    if (isArchId(x.id)) ids.reserve(x.id);
  const name = (id: string): string => ids.get(id);
  // The reader skips a line longer than 4,000 characters, so a title is cut
  // well short of that.
  const label = (text: string | undefined, id: string): string => {
    if (text === undefined || text === id) return '';
    if (text.length > MAX_TITLE)
      notes.add(
        'dropped',
        `The title of "${id}" was cut to ${MAX_TITLE} characters: an architecture line has a length limit.`,
        id
      );
    const cut = text.slice(0, MAX_TITLE);
    const bare = quoted(cut);
    return bare.startsWith('"') ? `["${escapeText(cut, ']')}"]` : `[${bare}]`;
  };
  const known = new Set(groups.map(g => g.id));
  const inGroup = (g: string | undefined): string =>
    g !== undefined && known.has(g) ? ` in ${name(g)}` : '';

  out.line('architecture-beta');
  out.indent(1);
  const tree = groupTree(groups);
  const writeGroup = (parent: string | undefined): void => {
    for (const g of tree.get(parent) ?? []) {
      groupFields(g, notes, ['parent', 'label']);
      if (g.style !== undefined) notes.dropped('A group style', g.id);
      out.line(`group ${name(g.id)}${label(g.label, g.id)}${inGroup(parent)}`);
      writeGroup(g.id);
    }
  };
  writeGroup(undefined);
  for (const n of doc.nodes) {
    nodeFields(n, notes, [
      'label',
      'shape',
      'icon',
      'group',
      ...(isJunction(n) ? (['w', 'h'] as const) : []),
    ]);
    if (n.style !== undefined || n.link !== undefined)
      notes.dropped('A service style or link', n.id);
    if (isJunction(n)) {
      if ((n.w ?? JUNCTION) !== JUNCTION || (n.h ?? JUNCTION) !== JUNCTION)
        notes.dropped('A size', n.id);
      out.line(`junction ${name(n.id)}${inGroup(n.group)}`);
    } else
      out.line(
        `service ${name(n.id)}${n.icon !== undefined ? `(${n.icon})` : ''}${label(n.label, n.id)}${inGroup(n.group)}`
      );
  }
  doc.edges.forEach((e, k) => {
    edgeFields(e, notes, ['fromPort', 'toPort']);
    if (e.style !== undefined || e.dash || e.routing !== undefined || e.hidden)
      notes.dropped('An edge style', e.id);
    if (e.id !== `link:${k}`) notes.renumbered('edges', e.id, `link:${k}`);
    // An edge to a group leaves from one of its services, marked `{group}`.
    const end = (
      id: string,
      port: string | undefined,
      dflt: string
    ): [string, string] | null => {
      if (known.has(id)) {
        const s = doc.nodes.find(n => n.group === id && !isJunction(n));
        return s ? [`${name(s.id)}{group}`, dflt] : null;
      }
      if (!doc.nodes.some(n => n.id === id)) return null;
      const side =
        port !== undefined && port in SIDES ? SIDES[port as Side] : undefined;
      if (side === undefined)
        notes.add(
          'not-reimported',
          `An architecture edge names the side it leaves and enters by; "${e.id}" names none, so it is written from the right to the left, and read back with those sides.`,
          e.id,
          'architecture sides'
        );
      return [name(id), side ?? dflt];
    };
    const from = end(e.from, e.fromPort, 'R');
    const to = end(e.to, e.toPort, 'L');
    if (!from || !to) {
      notes.add(
        'skipped',
        `Edge "${e.id}" ends at a group with no service or at nothing; an architecture edge needs a service, so it was left out.`,
        e.id
      );
      return;
    }
    const [a, as] = from;
    const [b, bs] = to;
    const start = e.fromHead !== undefined && e.fromHead !== 'none' ? '<' : '';
    const stop = e.toHead === 'none' ? '' : '>';
    if ((e.fromHead ?? 'solid') !== 'solid' && e.fromHead !== 'none')
      notes.approx(
        `An architecture edge has only arrows; a "${e.fromHead}" start is written as one`,
        e.id
      );
    if (e.toHead !== undefined && e.toHead !== 'none' && e.toHead !== 'solid')
      notes.approx(
        `An architecture edge has only arrows; a "${e.toHead}" end is written as one`,
        e.id
      );
    if ((e.label?.length ?? 0) > MAX_TITLE)
      notes.add(
        'dropped',
        `The label of "${e.id}" was cut to ${MAX_TITLE} characters: an architecture line has a length limit.`,
        e.id
      );
    const mid =
      e.label !== undefined
        ? `-[${escapeText(e.label.slice(0, MAX_TITLE), ']')}]-`
        : '--';
    out.line(`${a}:${as} ${start}${mid}${stop} ${bs}:${b}`);
  });
  return out.text();
}
