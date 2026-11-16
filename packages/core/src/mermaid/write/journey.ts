/**
 * A tree document as a Mermaid user journey: the title, then each section
 * with its tasks in order. A root drawn as a section (`stadium`) is a
 * section; any other root is a task before the first section. A card's
 * lines are its name, its score (`4/5`, or the text as written) and its
 * actors; a node under a task, however deep, is written as one more task
 * of its section, depth first.
 */
import type { DiagramDoc, DiagramNode } from '../../model/types';
import {
  droppedFields,
  groupFields,
  Lines,
  type Notes,
  nodeFields,
} from './common';
import { lineText, readOutline, SCORE_COLOURS, SECTION_SHAPE } from './outline';

/** The shapes a journey's nodes are drawn with. */
const OWN_SHAPES: ReadonlySet<string> = new Set([SECTION_SHAPE, 'rect']);

/** Any colon would end the name or the score, so each is a code. */
const COLON = /:/g;

/** Mermaid ends a task's text at a `;` or a `#`, so each is a code too. */
const ENDING = ';#';

/** A label as the text of a task line. */
const text = (label: string, first: boolean): string =>
  lineText(label, first, COLON, ENDING);

export function writeJourney(doc: DiagramDoc, notes: Notes): string {
  if (doc.layout !== undefined && doc.layout !== 'tree')
    notes.dropped('The layout name');
  if (doc.background !== undefined) notes.dropped('The background colour');
  if (doc.meta !== undefined) notes.dropped('Host data (meta)');
  if (doc.direction !== undefined)
    notes.dropped(`The direction ${doc.direction}`);

  for (const g of doc.groups ?? []) {
    groupFields(g, notes);
    notes.dropped('A group (a user journey has none)', g.id);
  }

  const { byId, children, roots, title } = readOutline(
    doc,
    notes,
    'a user journey'
  );

  for (const n of doc.nodes) {
    if (n === title?.node) continue;
    nodeFields(n, notes, ['label', 'shape', 'style', 'icon', 'group']);
    droppedFields(n, [['icon', 'A journey icon']], notes);
    for (const k of ['link', 'compartments', 'stereotype'] as const)
      if (n[k] !== undefined) notes.dropped(`A journey node's "${k}"`, n.id);
    if (n.shape !== undefined && !OWN_SHAPES.has(n.shape))
      notes.approx('A user journey draws only its own two shapes', n.id);
    const s = n.style;
    if (s) {
      const plain =
        Object.keys(s).every(k => k === 'color') &&
        typeof s.color === 'string' &&
        !s.color.startsWith('#');
      if (!plain) notes.dropped('A node style', n.id);
    }
  }

  const out = new Lines();
  out.line('journey');
  out.indent(1);
  if (title) out.line(`title ${text(title.text, false)}`);

  /** Counts for the ids the import would give. */
  let sections = 0;
  let tasks = 0;
  const expect = (n: DiagramNode, as: string, what: string): void => {
    if (n.id !== as) notes.renumbered(what, n.id, as);
  };

  const task = (n: DiagramNode): void => {
    expect(n, `task:${tasks++}`, 'journey tasks');
    const [name = '', score, ...rest] = (n.label ?? '').split('\n');
    const actors = rest
      .join(',')
      .split(',')
      .map(a => a.trim())
      .filter(Boolean);
    let value = (score ?? '').trim();
    const given = /^([1-5])\/5$/.exec(value);
    if (given) value = given[1] as string;
    else {
      if (value === '?') value = '';
      notes.approx(
        'A task with no score from 1 to 5 is written as it stands, which Mermaid itself may not draw',
        n.id
      );
    }
    const colour = n.style?.color;
    if (
      given &&
      colour !== undefined &&
      colour !== SCORE_COLOURS[Number(value) - 1]
    )
      notes.approx(
        'A card is coloured by its score, so another colour is read back as the score gives it',
        n.id
      );
    let line = `${text(name, true)}:`;
    if (value !== '' || actors.length > 0)
      line += ` ${value === '' ? '' : text(value, false)}`;
    if (actors.length > 0)
      line += `: ${actors.map(a => text(a, false)).join(', ')}`;
    out.line(line);
  };
  const walk = (id: string): void => {
    for (const c of children.get(id) ?? []) {
      task(byId.get(c) as DiagramNode);
      walk(c);
    }
  };

  let open = false;
  for (const r of roots) {
    if (r.shape === SECTION_SHAPE) {
      const label = (r.label ?? '').trim();
      if (label === '')
        notes.approx('A section with no text is written as "-"', r.id);
      expect(r, `section:${sections++}`, 'journey sections');
      out.line(`section ${label === '' ? '-' : text(label, false)}`);
      open = true;
      out.indent(1);
      walk(r.id);
      out.indent(-1);
    } else {
      if (open)
        notes.approx(
          'A task outside a section after a section is written inside it',
          r.id
        );
      task(r);
      walk(r.id);
    }
  }
  return out.text();
}
