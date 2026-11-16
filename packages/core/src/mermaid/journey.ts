/**
 * A parsed user journey to a document.
 *
 * The document is laid out as a tree. Each section is a node that is the
 * parent of its tasks, and tasks written before the first section are roots
 * of their own. A task is a card of up to three lines: its name, its score
 * as `4/5`, and its actors separated by commas. The score gives the card its
 * colour on a scale from the palette's rose (1) to its emerald (5); a task
 * whose score is missing, not a whole number or outside 1 to 5 has no
 * colour and a warning, and its score line is the text as written. A
 * section has no colour: the scores carry the meaning. A `title` is a node
 * of words alone, `title`, first among the roots.
 *
 * Nodes are `section:<n>` and `task:<n>`, each counted from 0 in source
 * order. The line into a node is `link:` followed by that node's id, so an
 * id never changes meaning as text arrives. The title's frame is `title`.
 */
import type { Label, Span } from '../mermaid-parser';
import type {
  JourneyDiagram,
  JourneyStatement,
  JourneyTask,
} from '../mermaid-parser/journey';
import type {
  DiagramDoc,
  DiagramEdge,
  DiagramNode,
  PaletteKey,
} from '../model/types';
import { accNote, plain, sayer } from './common';
import {
  frontNotes,
  SCORE_COLOURS,
  SECTION_SHAPE,
  titleNode,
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
  const edges: DiagramEdge[] = [];
  let sections = 0;
  let tasks = 0;
  let section: string | undefined;
  for (const st of d.body as JourneyStatement[])
    switch (st.kind) {
      case 'title':
        title = { label: st.label, span: st.span };
        break;
      case 'section':
        section = `section:${sections++}`;
        nodes.push({
          id: section,
          label: plain(say, st.label),
          shape: SECTION_SHAPE,
        });
        break;
      case 'task': {
        const id = `task:${tasks++}`;
        const { value, line } = scoreOf(st);
        const actors = st.actors.map(oneLine);
        const lines = [oneLine(st.name)];
        if (line !== undefined) lines.push(line);
        if (actors.length > 0) lines.push(actors.join(', '));
        nodes.push({
          id,
          label: lines.join('\n'),
          shape: 'rect',
          ...(value === undefined
            ? {}
            : { style: { color: SCORE_COLOURS[value - 1] as PaletteKey } }),
        });
        if (section !== undefined)
          edges.push({
            id: `link:${id}`,
            from: section,
            to: id,
            toHead: 'none',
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

  // The title is a node of words alone with no line to it, first among the
  // roots.
  const text = title ? plain(say, title.label) : front.title;
  if (text) nodes.unshift(titleNode(text));

  return { version: 1, kind: 'free', layout: 'tree', nodes, edges };
}
