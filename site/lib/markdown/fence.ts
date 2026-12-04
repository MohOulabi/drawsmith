import type { CodeNote } from '../code-notation';

/*
 * How code is written in a page's Markdown: as the reader writes it, with
 * no notation of the site's in it, so a model copies a file exactly as the
 * page's Copy button gives it. What the page shows on top of the code is
 * said in words after the block: the lines it tints, as "the lines that
 * matter", and its notes, numbered, each with its line.
 */

/** A fenced block, its fence longer than any run of backticks inside. */
export function fence(code: string, lang = '', title?: string): string {
  let longest = 0;
  for (const run of code.match(/`+/g) ?? [])
    longest = Math.max(longest, run.length);
  const ticks = '`'.repeat(Math.max(3, longest + 1));
  const info = [lang, title ? `title=${JSON.stringify(title)}` : '']
    .filter(Boolean)
    .join(' ');
  return `${ticks}${info}\n${code.replace(/\n$/, '')}\n${ticks}`;
}

/** A line of code as it is named after its block: its text, trimmed and
 *  cut short, so a reader finds it without counting lines. */
function lineText(lines: readonly string[], n: number): string {
  const text = (lines[n - 1] ?? '').trim();
  const cut = text.length > 60 ? `${text.slice(0, 57)}...` : text;
  return cut ? ` (\`${cut.replace(/`/g, "'")}\`)` : '';
}

/** Runs of lines in words, each with the text of its first line:
 *  "lines 17 to 25 (`useEffect(() => {`) and 28 to 30 (`<div>`)". */
export function sayRuns(lines: readonly number[], code: string): string {
  const all = code.split('\n');
  const runs: [number, number][] = [];
  for (const l of [...lines].sort((a, b) => a - b)) {
    const last = runs[runs.length - 1];
    if (last && l === last[1] + 1) last[1] = l;
    else runs.push([l, l]);
  }
  const words = runs.map(
    ([a, b]) => `${a === b ? `${a}` : `${a} to ${b}`}${lineText(all, a)}`
  );
  const list =
    words.length > 1
      ? `${words.slice(0, -1).join(', ')} and ${words[words.length - 1]}`
      : (words[0] ?? '');
  return lines.length === 1 ? `line ${list}` : `lines ${list}`;
}

/** What the page tints in a block and the notes on it, in words, for the
 *  lines after the block, each line named with its text. Empty when the
 *  block carries neither. `label` says what the tinted lines are. */
export function codeWords(
  code: string,
  options: {
    highlighted?: readonly number[];
    notes?: readonly CodeNote[];
    label?: string;
  }
): string {
  const { highlighted = [], notes = [] } = options;
  const out: string[] = [];
  if (highlighted.length)
    out.push(
      `${options.label ?? 'The lines that matter'}: ${sayRuns(highlighted, code)}.`
    );
  if (notes.length)
    out.push(
      [
        'Notes on this code:',
        '',
        ...notes.map(
          n => `${n.n}. ${capital(sayRuns([n.line], code))}: ${n.text}`
        ),
      ].join('\n')
    );
  return out.join('\n\n');
}

function capital(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** A block and the words on it, as one piece of Markdown. */
export function codeBlock(options: {
  code: string;
  lang?: string;
  title?: string;
  highlighted?: readonly number[];
  notes?: readonly CodeNote[];
}): string {
  const words = codeWords(options.code, {
    highlighted: options.highlighted ?? [],
    notes: options.notes ?? [],
  });
  const block = fence(options.code, options.lang, options.title);
  return words ? `${block}\n\n${words}` : block;
}
