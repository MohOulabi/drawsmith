// A visible record marker and field separator survive terminal selection.
// Git forbids ':' in refs, and subjects may contain additional separators.
export const LOG_COMMAND =
  "git --no-pager log --branches --topo-order -80 --no-color --decorate=short '--decorate-refs=refs/heads/*' --format='@%h::%p::%D::%an::%s'";

const rowStart = /^[a-f0-9]{4,64}(?=[ \t])/;

/** Recover the older tab format when copying from a terminal has expanded
 * each tab to a column stop. Never split names or subjects on every space. */
function terminalFields(line: string, width: number) {
  let cursor = 0;
  function column(pattern: RegExp) {
    const value = line.slice(cursor).match(pattern)?.[0] ?? '';
    const end = cursor + value.length;
    cursor = end + width - (end % width);
    if (cursor >= line.length || line.slice(end, cursor).trim()) return;
    return value;
  }
  const id = column(/^[0-9a-f]{4,64}/);
  const parents = column(/^[0-9a-f]{4,64}(?: [0-9a-f]{4,64}(?= ))*/);
  const refs = column(/^[^, ]+(?:, [^, ]+)*/);
  if (!id || parents === undefined || refs === undefined) return;
  // Prefer a run of padding over a single space inside a person's name.
  const rest = line.slice(cursor);
  const gaps = [...rest.matchAll(/ +(?=\S)/g)].filter(
    gap => (gap.index + gap[0].length) % width === 0 && gap[0].length <= width
  );
  // Multiple single-space boundaries are indistinguishable after pasting.
  const gap =
    gaps.find(g => g[0].length > 1) ??
    (gaps.length === 1 ? gaps[0] : undefined);
  if (!gap) return;
  return [
    id,
    parents,
    refs,
    rest.slice(0, gap.index),
    rest.slice(gap.index + gap[0].length),
  ];
}

interface Row {
  line: number;
  text: string;
}

export function logRows(input: string) {
  if (!input.trim())
    throw new Error('Paste the output of the Git command first.');
  if (input.length > 100_000)
    throw new Error('Use a shorter log, up to 100,000 characters.');
  const lines = input.trim().split(/\r\n?|\n/);
  const marked = lines[0].startsWith('@');
  const rows: Row[] = [];
  for (const [index, text] of lines.entries()) {
    const previous = rows.at(-1);
    if (marked ? /^@[^ ]+?::/.test(text) : rowStart.test(text)) {
      rows.push({ line: index + 1, text });
      if (rows.length > 80) throw new Error('Use up to 80 commits.');
    } else if (previous && !text.includes('\t')) {
      // A hard line break can split a long subject even inside a word.
      previous.text += text;
    } else {
      throw new Error(
        `Line ${index + 1} should start with a commit ID. Paste only the command output.`
      );
    }
  }
  return rows.map(({ line, text }) => {
    let fields: string[] | undefined;
    if (marked) {
      const [id, parents, refs, author, ...subject] = text.slice(1).split('::');
      if (subject.length)
        fields = [id, parents, refs, author, subject.join('::')];
    } else if (text.includes('\t')) {
      fields = text.split('\t');
    } else {
      fields = terminalFields(text, 8) ?? terminalFields(text, 4);
    }
    if (!fields || fields.length < 4)
      throw new Error(
        `Missing fields on line ${line}. Run the updated command above to preserve the separators.`
      );
    return { line, fields };
  });
}
