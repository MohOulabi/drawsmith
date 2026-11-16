/**
 * What the readers of the sectioned types (timelines and user journeys)
 * share: the notes for front matter and directives, and the node a title is
 * drawn as. A section is a `stadium` node, which the writers read back as
 * the mark of a section.
 */
import type { DiagramBase } from '../mermaid-parser';
import type { DiagramNode, PaletteKey } from '../model/types';
import type { Say } from './common';

/** The shape of a section's node. */
export const SECTION_SHAPE = 'stadium';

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

/** The node a title is drawn as: words alone, with no line to it. */
export function titleNode(text: string): DiagramNode {
  return {
    id: 'title',
    label: text,
    shape: 'text',
    style: { fontWeight: 600, fontSize: 20 },
  };
}
