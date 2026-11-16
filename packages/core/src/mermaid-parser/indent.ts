/**
 * What the parsers of indented diagrams share: the measure of a line's
 * indentation and the stack of open ancestors that gives each line its
 * parent. Each line is pushed and popped once, so a parser that uses them
 * stays linear.
 */
import type { Source } from './source';
import { span, warn } from './source';

/** How far a tab indents: to the next multiple of this. */
const TAB = 4;

/**
 * Makes a measure of indentation for one source. The measure takes the
 * offset where a line's text starts and gives the columns before it, a tab
 * reaching the next multiple of four. The first time the source mixes tabs
 * and spaces it says so once, as a `mixed-indentation` note.
 */
export function indentReader(src: Source): (a: number) => number {
  const t = src.text;
  let sawTab = false;
  let sawSpace = false;
  let mixed = false;
  return a => {
    let s = a;
    while (s > 0 && (t[s - 1] === ' ' || t[s - 1] === '\t')) s--;
    let col = 0;
    for (let i = s; i < a; i++)
      if (t[i] === '\t') {
        sawTab = true;
        col = Math.floor(col / TAB) * TAB + TAB;
      } else {
        sawSpace = true;
        col++;
      }
    if (sawTab && sawSpace && !mixed) {
      mixed = true;
      warn(
        src,
        'mixed-indentation',
        'info',
        'Some lines are indented with tabs and some with spaces; a tab was read as reaching the next multiple of four columns.',
        span(src, s, a)
      );
    }
    return col;
  };
}

/** The open ancestors of the line being read: indentation and item index,
 *  with indentation rising from the bottom. */
export interface Ancestors {
  /**
   * Puts an item with this indentation and index on the stack. Every open
   * item indented as much or more is closed first. Returns the index of the
   * nearest item left open, which is the new item's parent, or undefined
   * when there is none.
   */
  enter(indent: number, index: number): number | undefined;
}

/** Makes an empty stack of open ancestors. */
export function ancestors(): Ancestors {
  const open: [number, number][] = [];
  return {
    enter(indent, index) {
      while (
        open.length > 0 &&
        (open[open.length - 1] as [number, number])[0] >= indent
      )
        open.pop();
      const up = open[open.length - 1];
      open.push([indent, index]);
      return up?.[1];
    },
  };
}
