/**
 * A journey document as a Mermaid user journey, the reverse of how the
 * import reads one: the title, then each stage with its tasks in order. On
 * the board each group is a stage, and the nodes it holds, at any depth,
 * are its tasks in the order they are seated; a first stage with no title
 * holds the tasks written before the first section, and a node on the
 * board in no stage is a task of the stage before it. A card's lines are
 * its name, its score (`4/5`, or the text as written) and its actors.
 */
import type { DiagramDoc, DiagramNode } from '../../model/types';
import {
  droppedFields,
  groupFields,
  Lines,
  type Notes,
  nodeFields,
} from './common';
import {
  BOARD_GAP,
  BOARD_ID,
  lineText,
  nodesIn,
  readBoard,
  SCORE_COLOURS,
} from './outline';

/** Any colon would end the name or the score, so each is a code. */
const COLON = /:/g;

/** Mermaid ends a task's text at a `;` or a `#`, so each is a code too. */
const ENDING = ';#';

/** A label as the text of a task line. */
const text = (label: string, first: boolean): string =>
  lineText(label, first, COLON, ENDING);

export function writeJourney(doc: DiagramDoc, notes: Notes): string {
  if (doc.layout !== undefined) notes.dropped('The layout name');
  if (doc.background !== undefined) notes.dropped('The background colour');
  if (doc.meta !== undefined) notes.dropped('Host data (meta)');
  if (doc.direction !== undefined)
    notes.droppedShown(`The direction ${doc.direction}`);

  const { title, wrappers, parts } = readBoard(doc, notes, 'a user journey');
  const board = wrappers[wrappers.length - 1];
  for (const w of wrappers) {
    groupFields(w, notes, ['layout', 'frame', 'group']);
    if (w.label !== undefined) notes.dropped('A board title', w.id);
    if (w.style !== undefined) notes.dropped('A board style', w.id);
  }
  if (board) {
    if (board.id !== BOARD_ID) notes.renumbered('boards', board.id, BOARD_ID);
    if ((board.layout?.gap ?? 16) !== BOARD_GAP)
      notes.dropped('A space between stages', board.id);
  }

  for (const n of doc.nodes) {
    if (n === title?.node) continue;
    nodeFields(n, notes, ['label', 'shape', 'style', 'icon', 'group']);
    droppedFields(n, [['icon', 'A journey icon']], notes);
    for (const k of ['link', 'compartments', 'stereotype'] as const)
      if (n[k] !== undefined) notes.dropped(`A journey node's "${k}"`, n.id);
    if (n.shape !== undefined && n.shape !== 'rect')
      notes.approx('A user journey draws its tasks as cards', n.id);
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
  const expect = (id: string, as: string, what: string): void => {
    if (id !== as) notes.renumbered(what, id, as);
  };
  const body = (s: string): void => out.line(s);

  const task = (n: DiagramNode): void => {
    expect(n.id, `task:${tasks++}`, 'journey tasks');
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
  let open = false;
  for (const p of parts) {
    if ('node' in p) {
      if (open)
        notes.approx(
          'A task outside a stage after a stage is written in the stage before it',
          p.node.id
        );
      else if (sections === 0) sections = 1;
      task(p.node);
      continue;
    }
    const g = p.group;
    groupFields(g, notes, ['layout', 'group']);
    const style = g.style ?? {};
    if (Object.keys(style).some(k => k !== 'header'))
      notes.dropped('A stage style', g.id);
    if (g.layout?.gap !== undefined)
      notes.dropped('A space between tasks', g.id);
    const label = (g.label ?? '').trim();
    const leading = !open && sections === 0 && g.label === undefined;
    expect(g.id, `section:${sections++}`, 'journey sections');
    if (!leading) {
      if (label === '')
        notes.approx('A stage with no text is written as "-"', g.id);
      body(`section ${label === '' ? '-' : text(label, false)}`);
      open = true;
    }
    if (open) out.indent(1);
    for (const q of p.parts) {
      if (!('node' in q)) notes.dropped('A group inside a stage', q.group.id);
      for (const n of nodesIn(q)) task(n);
    }
    if (open) out.indent(-1);
  }
  return out.text();
}
