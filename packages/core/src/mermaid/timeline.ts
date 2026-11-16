/**
 * A parsed timeline to a document.
 *
 * The document is laid out as a tree. Each time period is a node and its
 * events hang under it in a chain of plain dashed lines, one under the next;
 * each section is a node that is the parent of its periods. When sections
 * exist, periods written before the first one go under a section node with
 * no text, so every period stays on one row. A timeline with no sections has
 * its periods as roots. The default direction (`LR`, periods along a row) is
 * the tree top to bottom; `TD` is the tree left to right. A section's colour
 * is the palette key of its place among the sections, and its periods and
 * events share it; with no sections each period has the colour of its own
 * place. `disableMulticolor` in the front matter leaves everything in the
 * theme's one colour. A `title` is a node of words alone, `title`, first
 * among the roots.
 *
 * Nodes are `section:<n>` (n counts sections from 0), * one with no text), `period:<n>` and `event:<n>`, each counted from 0 in
 * source order. The line into a node is `link:` followed by that node's id,
 * so an id never changes meaning as text arrives. The title's frame is
 * `title`.
 */
import type { Label, Span } from '../mermaid-parser';
import type {
  TimelineDiagram,
  TimelineStatement,
} from '../mermaid-parser/timeline';
import { PALETTE_KEYS } from '../model/constants';
import type {
  DiagramDoc,
  DiagramEdge,
  DiagramNode,
  NodeStyle,
  PaletteKey,
} from '../model/types';
import { accNote, plain, sayer } from './common';
import { frontNotes, SECTION_SHAPE, titleNode } from './headings';
import type { Warnings } from './warnings';

interface Period {
  label: Label;
  events: Label[];
  /** The index of the section it is under, or -1 before the first. */
  section: number;
}

/** `disableMulticolor: true` in the front matter, under `config:` and
 *  `timeline:` or on its own. */
function multicolorOff(raw: string): boolean {
  return /^[ \t]*disableMulticolor[ \t]*:[ \t]*(true|yes|1)\b/im.test(raw);
}

/** Front matter lines this reader acts on or has no need to report. */
const KNOWN_FRONT = /^(title|config|timeline|disablemulticolor)\s*:/i;

export function timelineToDoc(d: TimelineDiagram, w: Warnings): DiagramDoc {
  const say = sayer(w);

  const front = frontNotes(
    say,
    d,
    KNOWN_FRONT,
    'the title and disableMulticolor'
  );
  const plainColours = multicolorOff(front.raw);
  const frontTitle = front.title;

  let title: { label: Label; span: Span } | undefined;
  const sections: Label[] = [];
  const periods: Period[] = [];
  for (const st of d.body as TimelineStatement[])
    switch (st.kind) {
      case 'title':
        title = { label: st.label, span: st.span };
        break;
      case 'section':
        sections.push(st.label);
        break;
      case 'period':
        periods.push({
          label: st.label,
          events: [...st.events],
          section: sections.length - 1,
        });
        break;
      case 'events':
        (periods[st.period] as Period).events.push(...st.events);
        break;
      case 'accTitle':
      case 'accDescr':
        accNote(say, st.kind, st.span);
        break;
      case 'comment':
        break;
    }

  const colourOf = (i: number): PaletteKey | undefined =>
    plainColours
      ? undefined
      : (PALETTE_KEYS[i % PALETTE_KEYS.length] as PaletteKey);
  const styled = (n: DiagramNode, key: PaletteKey | undefined): DiagramNode => {
    if (key === undefined) return n;
    const style: NodeStyle = { color: key };
    return { ...n, style };
  };

  const nodes: DiagramNode[] = [];
  const edges: DiagramEdge[] = [];
  const line = (from: string, to: string): void => {
    edges.push({
      id: `link:${to}`,
      from,
      to,
      toHead: 'none',
      dash: true,
    });
  };

  let events = 0;
  const addPeriod = (p: Period, i: number): void => {
    const loose = p.section < 0 && sections.length > 0;
    const key = sections.length > 0 ? colourOf(p.section) : colourOf(i);
    const id = `period:${i}`;
    nodes.push(
      styled(
        { id, label: plain(say, p.label), shape: 'rect' },
        loose ? undefined : key
      )
    );
    if (p.section >= 0) line(`section:${p.section}`, id);
    let from = id;
    for (const e of p.events) {
      const eid = `event:${events++}`;
      nodes.push(
        styled(
          { id: eid, label: plain(say, e), shape: 'round' },
          loose ? undefined : key
        )
      );
      line(from, eid);
      from = eid;
    }
  };

  // Periods written before the first section are roots of their own, ahead
  // of the sections.
  periods.forEach((p, i) => {
    if (p.section < 0) addPeriod(p, i);
  });
  sections.forEach((label, i) => {
    nodes.push(
      styled(
        { id: `section:${i}`, label: plain(say, label), shape: SECTION_SHAPE },
        colourOf(i)
      )
    );
  });
  periods.forEach((p, i) => {
    if (p.section >= 0) addPeriod(p, i);
  });

  // Edges in the order of what they lead to, which for a source read in
  // order is the order the nodes were made in.
  const order = new Map(nodes.map((n, i) => [n.id, i]));
  edges.sort(
    (a, b) => (order.get(a.to) as number) - (order.get(b.to) as number)
  );

  // The title is a node of words alone with no line to it, first among
  // the roots. Lines from it to the rest would have to change as the first
  // section arrives.
  const text = title ? plain(say, title.label) : frontTitle;
  if (text) nodes.unshift(titleNode(text));

  return {
    version: 1,
    kind: 'free',
    layout: 'tree',
    ...(d.direction?.value === 'TD' ? { direction: 'LR' as const } : {}),
    nodes,
    edges,
  };
}
