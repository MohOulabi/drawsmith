/**
 * What the readers of the sectioned types (timelines and user journeys)
 * share: the notes for front matter and directives, the node a title is
 * drawn as, and the stacks both are read into.
 *
 * Both are lists in columns, read as stacks: a group `board`, not drawn,
 * stacks its parts across (a timeline read `TD` stacks them down), each
 * a frame drawn as a header alone (`GroupStyle.header`), so its members
 * stand under a coloured heading. With a title, the title node and the
 * board are stacked down in a group that is not drawn either, `timeline`
 * or `journey`, so the title stands over the board.
 */
import type { DiagramBase } from '../mermaid-parser';
import type {
  DiagramDoc,
  DiagramGroup,
  DiagramNode,
  PaletteKey,
} from '../model/types';
import type { Say } from './common';

/** The id of the group that stacks a timeline's or a journey's parts. */
export const BOARD_ID = 'board';

/** Space between the parts a board holds. */
export const BOARD_GAP = 32;

/** How wide every event of a timeline is, so its period's rail runs
 *  through the middle of each. */
export const EVENT_WIDTH = 160;

/** The colour of a user journey's card for each score, 1 first: the
 *  palette's rose for the lowest, its emerald for the highest. */
export const SCORE_COLOURS: readonly PaletteKey[] = [
  'rose',
  'amber',
  'sky',
  'teal',
  'emerald',
];

/**
 * Says what the reader leaves out of the front matter and the directives of
 * `d`: every front matter line that `known` does not match, and each
 * `%%{ }%%` directive. Returns the front matter's title and its text.
 */
export function frontNotes(
  say: Say,
  d: DiagramBase,
  known: RegExp,
  applied: string
): { title?: string; raw: string } {
  const fm = d.frontMatter;
  if (fm) {
    const other = fm.raw
      .split('\n')
      .some(l => l.trim() && !known.test(l.trim()));
    if (other)
      say(
        'ignored-config',
        'info',
        `Front matter settings other than ${applied} are not applied.`,
        fm.span
      );
  }
  for (const dir of d.directives)
    say(
      'ignored-config',
      'info',
      'The "%%{ }%%" directive was skipped; its settings are not applied.',
      dir
    );
  return { ...(fm?.title ? { title: fm.title } : {}), raw: fm?.raw ?? '' };
}

/** The node a title is drawn as: words alone. */
export function titleNode(text: string): DiagramNode {
  return {
    id: 'title',
    label: text,
    shape: 'text',
    style: { fontWeight: 600, fontSize: 20 },
  };
}

/**
 * The document of a timeline or a journey: `nodes` and `groups` as read,
 * with the board first among the groups when it holds anything, and, with
 * a title, the title first among the nodes and both stacked in the group
 * `outer`. The board is `board`, which the caller has given as the group
 * of what it holds directly.
 */
export function stackedDoc(
  outer: 'timeline' | 'journey',
  title: string | undefined,
  nodes: DiagramNode[],
  groups: DiagramGroup[],
  board: Omit<DiagramGroup, 'id'>
): DiagramDoc {
  const all: DiagramGroup[] = [];
  const top: DiagramNode[] = [];
  const held = groups.length > 0;
  if (title) {
    all.push({
      id: outer,
      frame: false,
      layout: { name: 'stack' },
    });
    top.push({ ...titleNode(title), group: outer });
  }
  if (held)
    all.push({
      id: BOARD_ID,
      ...(title ? { group: outer } : {}),
      ...board,
    });
  all.push(...groups);
  return {
    version: 1,
    kind: 'free',
    nodes: [...top, ...nodes],
    edges: [],
    ...(all.length > 0 ? { groups: all } : {}),
  };
}
