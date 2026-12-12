/**
 * A parsed timeline to a document of stacks.
 *
 * Each time period is a frame drawn as a header alone (`header`) titled
 * with the period, stacking its events down on a dashed rail, each event
 * a `round` node `EVENT_WIDTH` wide. Each section is a frame drawn as a
 * header alone over its periods, stacked across. The board, `board`, not
 * drawn, stacks the periods written before the first section and then
 * the sections across, `BOARD_GAP` apart, with a solid rail through
 * them where the periods' rails begin: the timeline's line. `timeline
 * TD` turns every stack: the board and the sections stack down, and a
 * period stacks its events across. A section's colour is the palette key
 * of its place among the sections, and its periods and events share it;
 * periods before the first section have none, and with no sections each
 * period has the colour of its own place. `disableMulticolor` in the
 * front matter leaves everything in the theme's one colour. A `title` is
 * a node of words alone, `title`, stacked over the board in the group
 * `timeline`.
 *
 * Ids: sections are `section:<n>` (n counts sections from 0), periods
 * `period:<n>` and events `event:<n>`, each counted from 0 in source
 * order, so an id never changes meaning as text arrives. The document has
 * no lines.
 */
import type { Label, Span } from '../mermaid-parser';
import type {
  TimelineDiagram,
  TimelineStatement,
} from '../mermaid-parser/timeline';
import { PALETTE_KEYS } from '../model/constants';
import type {
  DiagramDoc,
  DiagramGroup,
  DiagramNode,
  GroupLayout,
  GroupStyle,
  PaletteKey,
  StackAxis,
} from '../model/types';
import { accNote, plain, sayer } from './common';
import {
  BOARD_GAP,
  BOARD_ID,
  EVENT_WIDTH,
  frontNotes,
  stackedDoc,
} from './headings';
import type { Warnings } from './warnings';

interface Period {
  label: Label;
  events: Label[];
  /** The index of the section it is in, or -1 before the first. */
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
  const td = d.direction?.value === 'TD';
  // A stack down is the default and is not written.
  const stack = (axis: StackAxis): GroupLayout =>
    axis === 'down' ? { name: 'stack' } : { name: 'stack', axis };
  const row: StackAxis = td ? 'down' : 'across';
  const column: StackAxis = td ? 'across' : 'down';
  const coloured = (
    style: GroupStyle,
    key: PaletteKey | undefined
  ): GroupStyle => (key === undefined ? style : { ...style, color: key });

  const nodes: DiagramNode[] = [];
  const loose: DiagramGroup[] = [];
  const inSections: DiagramGroup[] = [];
  let events = 0;
  periods.forEach((p, i) => {
    const key =
      sections.length > 0
        ? p.section < 0
          ? undefined
          : colourOf(p.section)
        : colourOf(i);
    const id = `period:${i}`;
    (p.section < 0 ? loose : inSections).push({
      id,
      group: p.section < 0 ? BOARD_ID : `section:${p.section}`,
      label: plain(say, p.label),
      style: coloured({ header: true, rail: 'dashed' }, key),
      layout: stack(column),
    });
    for (const e of p.events)
      nodes.push({
        id: `event:${events++}`,
        label: plain(say, e),
        shape: 'round',
        w: EVENT_WIDTH,
        group: id,
        ...(key === undefined ? {} : { style: { color: key } }),
      });
  });
  const sectionGroups = sections.map(
    (label, i): DiagramGroup => ({
      id: `section:${i}`,
      group: BOARD_ID,
      label: plain(say, label),
      style: coloured({ header: true }, colourOf(i)),
      layout: stack(row),
    })
  );

  const text = title ? plain(say, title.label) : front.title;
  return stackedDoc(
    'timeline',
    text,
    nodes,
    [...loose, ...sectionGroups, ...inSections],
    {
      frame: false,
      style: { rail: 'solid' },
      layout: { ...stack(row), gap: BOARD_GAP },
    }
  );
}
