/*
 * The words of the reference pages come from the code: its comments, the
 * JSON Schema's descriptions. The site writes no semicolon and no dash as
 * punctuation, so a comment is read in the site's punctuation: a clause
 * after a semicolon becomes a sentence of its own, and a dash between
 * words becomes a comma. Code inside backticks is left as it is.
 */

/** One comment's text in the site's punctuation, on one line. */
export function plainly(text: string): string {
  const parts = text
    .replace(/\s+/g, ' ')
    .trim()
    .split(/(`[^`]*`)/);
  return parts
    .map((part, i) => {
      if (i % 2 === 1) return part;
      return part
        .replace(/\s+[—–]\s+/g, ', ')
        .replace(/\s+-{1,2}\s+/g, ', ')
        .replace(/;\s*([a-z])?/g, (_m, next?: string) =>
          next ? `. ${next.toUpperCase()}` : '. '
        );
    })
    .join('')
    .replace(/\.\s*\./g, '.')
    .trim();
}

/** An id for an element of a reference page, from its parts. */
export function refId(...parts: string[]): string {
  return parts
    .join('-')
    .replace(/[^A-Za-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .toLowerCase();
}
