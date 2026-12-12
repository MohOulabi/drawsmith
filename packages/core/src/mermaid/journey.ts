/**
 * A parsed user journey to a document of stacks.
 *
 * Each section is a stage: a frame drawn as a header alone (`header`)
 * titled with the section, stacking its tasks across in the order they
 * are written. Tasks written before the first section are in a stage
 * with no title of their own. The board, `board`, not drawn, stacks the
 * stages across, `BOARD_GAP` apart. A task is a card of up to three
 * lines: its name, its score as `4/5`, and its actors separated by
 * commas. The score gives the card its colour on a scale from the
 * palette's rose (1) to its emerald (5); a task whose score is missing,
 * not a whole number or outside 1 to 5 has no colour and a warning, and
 * its score line is the text as written. A stage has no colour: the
 * scores carry the meaning. A `title` is a node of words alone, `title`,
 * stacked over the board in the group `journey`.
 *
 * Ids: stages are `section:<n>` and tasks `task:<n>`, each counted from 0
 * in source order, a stage with no title counted with the rest, so an id
 * never changes meaning as text arrives. The document has no lines.
 */
import type { Label, Span } from '../mermaid-parser';
import type {
  JourneyDiagram,
  JourneyStatement,
  JourneyTask,
} from '../mermaid-parser/journey';
import type {
  DiagramDoc,
  DiagramGroup,
  DiagramNode,
  PaletteKey,
} from '../model/types';
import { accNote, plain, sayer } from './common';
import {
  BOARD_GAP,
  BOARD_ID,
  frontNotes,
  SCORE_COLOURS,
  stackedDoc,
} from './headings';
import type { Warnings } from './warnings';

/** Front matter lines this reader has no need to report. */
const KNOWN_FRONT = /^(title|config|journey)\s*:/i;

export function journeyToDoc(d: JourneyDiagram, w: Warnings): DiagramDoc {
  const say = sayer(w);
  const front = frontNotes(say, d, KNOWN_FRONT, 'the title');

  /** Text with its line breaks read as blanks, since a line break would
   *  split the card's lines. */
  const oneLine = (label: Label): string => {
    const text = plain(say, label);
    if (!text.includes('\n')) return text;
    say(
      'formatting-dropped',
      'info',
      'A line break in a task was read as a blank: a card keeps its name, score and actors on lines of their own.',
      label.span
    );
    return text.replace(/\s*\n\s*/g, ' ');
  };

  /** The score of a task and the line that shows it. */
  const scoreOf = (task: JourneyTask): { value?: number; line?: string } => {
    const name = task.name.text;
    if (!task.score) {
      say(
        'invalid-value',
        'warning',
        `The task "${name}" has no score, which is a whole number from 1 to 5; it has no colour.`,
        task.span
      );
      return task.actors.length > 0 ? { line: '?' } : {};
    }
    const line = oneLine(task.score);
    if (/^[1-5]$/.test(line)) return { value: Number(line), line: `${line}/5` };
    say(
      'invalid-value',
      'warning',
      /^[+-]?\d+$/.test(line)
        ? `The score "${line}" of the task "${name}" is outside 1 to 5; it has no colour.`
        : `The score "${line}" of the task "${name}" is not a whole number from 1 to 5; it has no colour.`,
      task.score.span
    );
    return { line };
  };

  let title: { label: Label; span: Span } | undefined;
  const nodes: DiagramNode[] = [];
  const stages: DiagramGroup[] = [];
  const stage = (label?: string): string => {
    const id = `section:${stages.length}`;
    stages.push({
      id,
      group: BOARD_ID,
      ...(label === undefined ? {} : { label }),
      style: { header: true },
      layout: { name: 'stack', axis: 'across' },
    });
    return id;
  };
  let tasks = 0;
  let section: string | undefined;
  for (const st of d.body as JourneyStatement[])
    switch (st.kind) {
      case 'title':
        title = { label: st.label, span: st.span };
        break;
      case 'section':
        section = stage(plain(say, st.label));
        break;
      case 'task': {
        const id = `task:${tasks++}`;
        const { value, line } = scoreOf(st);
        const actors = st.actors.map(oneLine);
        const lines = [oneLine(st.name)];
        if (line !== undefined) lines.push(line);
        if (actors.length > 0) lines.push(actors.join(', '));
        // Tasks before the first section stand in a stage of their own.
        section ??= stage();
        nodes.push({
          id,
          label: lines.join('\n'),
          shape: 'rect',
          group: section,
          ...(value === undefined
            ? {}
            : { style: { color: SCORE_COLOURS[value - 1] as PaletteKey } }),
        });
        break;
      }
      case 'accTitle':
      case 'accDescr':
        accNote(say, st.kind, st.span);
        break;
      case 'comment':
        break;
    }

  const text = title ? plain(say, title.label) : front.title;
  return stackedDoc('journey', text, nodes, stages, {
    frame: false,
    layout: { name: 'stack', axis: 'across', gap: BOARD_GAP },
  });
}
