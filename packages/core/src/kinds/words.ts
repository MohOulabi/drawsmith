/* The kind's words as an editor hands them over, with how the editor
   writes numbers, so `fillWord` writes a number as the editor's language
   does without being told. The writer rides under a symbol of the
   runtime's registry, so every copy of the library reads the same one. */

import type { KindWords } from './kind';

/** Where the number writer rides on a kind's words. */
export const WORDS_NUMBER: unique symbol = Symbol.for(
  'drawsmith.kind-words.number'
) as never;

/** Words that may carry the editor's number writer. */
type Numbered = KindWords & {
  readonly [WORDS_NUMBER]?: (n: number) => string;
};

/**
 * `words` with `number` as the way their numbers are written, kept off
 * the words' own keys (a copy, `words` left as it was).
 * @internal
 */
export function wordsWithNumbers(
  words: KindWords,
  number: (n: number) => string
): KindWords {
  const out = { ...words };
  Object.defineProperty(out, WORDS_NUMBER, { value: number });
  return out;
}

/** How the editor that gave `words` writes a number, or undefined for
 *  words no editor gave. */
export function numberWriterOf(
  words: KindWords
): ((n: number) => string) | undefined {
  const write = (words as Numbered)[WORDS_NUMBER];
  return typeof write === 'function' ? write : undefined;
}
