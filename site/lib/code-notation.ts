/*
 * The notation a writer puts in an example's files, read before the code
 * is coloured. Each is a comment at the end of a line, in any of the forms
 * the language allows (`// [!x]`, `/* [!x] *\/`, `{/* [!x] *\/}`):
 *
 *   [!code highlight]     this line is tinted; `[!code highlight:3]` it
 *                         and the next two (`hl` is the same)
 *   [!code ++] [!code --] this line was added or taken away
 *   [!mark save]          this line is tinted and belongs to the mark
 *                         `save`, which prose can point at; `[!mark
 *                         save:4]` it and the next three
 *   [!note Some words.]   a note on this line, numbered in order
 *
 * A comment that holds only notation goes from the code; other words in
 * the comment stay. A line that holds only such a comment goes too, and
 * what it says is about the next line. What is left is the file as the
 * reader writes it, which is what is shown and what Copy copies.
 */

/** A writer's note on one line of the code. */
export interface CodeNote {
  /** Its number, from 1, in the order of the lines. */
  n: number;
  /** The line it is on, from 1, in the code as shown. */
  line: number;
  text: string;
}

/** A file's code with its notation read out. Lines count from 1 in `code`. */
export interface ReadNotation {
  /** The code as the reader writes it, with every notation removed. */
  code: string;
  /** Lines tinted: highlighted or in a mark. */
  highlighted: ReadonlySet<number>;
  /** Lines marked as added and taken away. */
  added: ReadonlySet<number>;
  removed: ReadonlySet<number>;
  /** The lines of each named mark, in order. */
  marks: ReadonlyMap<string, readonly number[]>;
  notes: readonly CodeNote[];
}

/** One piece of notation: what it does, its argument and its reach. */
type Piece =
  | { kind: 'highlight' | 'add' | 'remove'; count: number }
  | { kind: 'mark'; name: string; count: number }
  | { kind: 'note'; text: string };

/** Any notation, inside a comment. */
const PIECE =
  /\[!(?:code (highlight|hl|\+\+|--)(?::(\d+))?|mark ([A-Za-z][\w-]*)(?::(\d+))?|note ([^\]]*))\]/g;

/** The start of a comment that may hold notation, preceded by a space or
 *  the start of the line, so `https://` inside a string is not one. */
const OPENER = /(^|\s)(\{\/\*|\/\*|\/\/)/g;

/** The pieces in a comment's text, and the text with them taken out. */
function piecesIn(
  text: string,
  where: string
): { pieces: Piece[]; rest: string } {
  const pieces: Piece[] = [];
  for (const m of text.matchAll(PIECE)) {
    const [, code, codeCount, mark, markCount, note] = m;
    if (code) {
      const kind =
        code === '++' ? 'add' : code === '--' ? 'remove' : 'highlight';
      pieces.push({ kind, count: Number(codeCount ?? 1) });
    } else if (mark)
      pieces.push({ kind: 'mark', name: mark, count: Number(markCount ?? 1) });
    else {
      const words = (note ?? '').trim();
      if (!words) throw new Error(`${where}: a note with no words`);
      pieces.push({ kind: 'note', text: words });
    }
  }
  for (const piece of pieces)
    if ('count' in piece && piece.count < 1)
      throw new Error(`${where}: a mark must cover one line or more`);
  return { pieces, rest: text.replace(PIECE, '').trim() };
}

/** A line with its notation taken out: what is left of it, and the
 *  pieces. A line that held a notation it cannot read keeps the line as
 *  it was, and the read fails. */
function readLine(
  line: string,
  where: string
): { text: string; pieces: Piece[]; only: boolean } {
  const at = line.search(/\[!(?:code|mark|note)\b/);
  if (at < 0) return { text: line, pieces: [], only: false };
  let open: { index: number; token: string } | undefined;
  for (const m of line.matchAll(OPENER)) {
    const index = m.index + (m[1] ?? '').length;
    if (index < at) open = { index, token: m[2] ?? '' };
  }
  if (!open)
    throw new Error(`${where}: notation outside a comment: ${line.trim()}`);
  const close =
    open.token === '{/*' ? '*/}' : open.token === '/*' ? '*/' : undefined;
  const inner = line.slice(open.index + open.token.length);
  const end = close ? inner.lastIndexOf(close) : inner.length;
  if (end < 0) throw new Error(`${where}: a comment that does not end here`);
  const after = close ? inner.slice(end + close.length) : '';
  if (after.trim())
    throw new Error(`${where}: notation must be in the line's last comment`);
  const { pieces, rest } = piecesIn(inner.slice(0, end), where);
  if (/\[!/.test(rest))
    throw new Error(`${where}: notation this site does not read: ${rest}`);
  const before = line.slice(0, open.index).replace(/\s+$/, '');
  const comment = rest
    ? `${open.token} ${rest}${close ? ` ${close}` : ''}`
    : '';
  const text = comment ? (before ? `${before} ${comment}` : comment) : before;
  // Keep the line's own indent when only a comment's words are left.
  const indent = /^\s*/.exec(line)?.[0] ?? '';
  return {
    text: !before && comment ? `${indent}${comment}` : text,
    pieces,
    only: !before && !comment,
  };
}

/**
 * Reads the notation out of a file's text, giving the code as shown and
 * copied, and what each line carries. `where` names the file in errors:
 * notation that cannot be read stops the build rather than reaching a
 * page.
 */
export function readNotation(source: string, where = 'code'): ReadNotation {
  const kept: string[] = [];
  const waiting: Piece[] = [];
  const placed: { line: number; pieces: Piece[] }[] = [];
  source.split('\n').forEach((raw, i) => {
    const { text, pieces, only } = readLine(raw, `${where}:${i + 1}`);
    if (only) {
      waiting.push(...pieces);
      return;
    }
    kept.push(text);
    const all = [...waiting, ...pieces];
    waiting.length = 0;
    if (all.length) placed.push({ line: kept.length, pieces: all });
  });
  if (waiting.length)
    throw new Error(`${where}: notation on the last line has no line after it`);
  // Lines past the end are not marked: a count may not run off the file.
  const total = kept.length;
  const highlighted = new Set<number>();
  const added = new Set<number>();
  const removed = new Set<number>();
  const marks = new Map<string, number[]>();
  const notes: CodeNote[] = [];
  const span = (from: number, count: number): number[] => {
    if (from + count - 1 > total)
      throw new Error(`${where}:${from}: a mark runs past the end of the file`);
    return Array.from({ length: count }, (_, k) => from + k);
  };
  for (const { line, pieces } of placed)
    for (const piece of pieces) {
      if (piece.kind === 'note') {
        notes.push({ n: 0, line, text: piece.text });
        continue;
      }
      const lines = span(line, piece.count);
      const into =
        piece.kind === 'add'
          ? added
          : piece.kind === 'remove'
            ? removed
            : highlighted;
      for (const l of lines) into.add(l);
      if (piece.kind === 'mark') {
        const list = marks.get(piece.name) ?? [];
        for (const l of lines) if (!list.includes(l)) list.push(l);
        marks.set(
          piece.name,
          list.sort((a, b) => a - b)
        );
      }
    }
  notes.forEach((note, i) => {
    note.n = i + 1;
  });
  return {
    code: kept.join('\n'),
    highlighted,
    added,
    removed,
    marks,
    notes,
  };
}

/** The run of import statements at the top of a file: its first and last
 *  line (from 1) and how many imports it holds. Directives such as
 *  `'use client'`, comments and blank lines may come before it. */
export interface ImportRun {
  first: number;
  last: number;
  count: number;
}

/** The import run at the top of `code`, if it has one. */
export function importRun(code: string): ImportRun | undefined {
  const lines = code.split('\n');
  let i = 0;
  const skip = (line: string) =>
    !line.trim() ||
    /^\s*(?:\/\/|\/\*|\*)/.test(line) ||
    /^\s*['"]use (?:client|server)['"];?\s*$/.test(line);
  while (i < lines.length && skip(lines[i] ?? '')) i++;
  let first = -1;
  let last = -1;
  let count = 0;
  while (i < lines.length) {
    const line = lines[i] ?? '';
    if (!line.trim()) {
      i++;
      continue;
    }
    if (!/^import\b/.test(line)) break;
    if (first < 0) first = i;
    // An import runs to the line that names where it comes from.
    let end = i;
    while (
      end < lines.length &&
      !/(?:from\s+)?['"][^'"]+['"];?\s*$/.test(lines[end] ?? '')
    )
      end++;
    count++;
    last = end;
    i = end + 1;
  }
  if (count === 0) return undefined;
  return { first: first + 1, last: last + 1, count };
}

/** Import runs of this many imports or more fold in a file with marks. */
export const FOLD_IMPORTS_FROM = 3;

/**
 * The imports to fold in a file: its import run, when the file marks
 * lines of its own (tinted, added, taken away or noted), none of the run's
 * lines is among them, and the run holds `FOLD_IMPORTS_FROM` imports or
 * more. Nothing else is ever folded.
 */
export function importFold(read: ReadNotation): ImportRun | undefined {
  const marked = new Set([
    ...read.highlighted,
    ...read.added,
    ...read.removed,
    ...read.notes.map(n => n.line),
  ]);
  if (marked.size === 0) return undefined;
  const run = importRun(read.code);
  if (!run || run.count < FOLD_IMPORTS_FROM) return undefined;
  for (let l = run.first; l <= run.last; l++)
    if (marked.has(l)) return undefined;
  return run;
}

/** Lines as a reader says them: "line 4", "lines 12 to 18", "lines 3,
 *  7 to 9 and 12". */
export function sayLines(lines: readonly number[]): string {
  const runs: [number, number][] = [];
  for (const l of [...lines].sort((a, b) => a - b)) {
    const last = runs[runs.length - 1];
    if (last && l === last[1] + 1) last[1] = l;
    else runs.push([l, l]);
  }
  const words = runs.map(([a, b]) => (a === b ? `${a}` : `${a} to ${b}`));
  const list =
    words.length > 1
      ? `${words.slice(0, -1).join(', ')} and ${words[words.length - 1]}`
      : (words[0] ?? '');
  return lines.length === 1 ? `line ${list}` : `lines ${list}`;
}

/** Lines `first` to `last` (from 1) of a read file, numbered from 1 again,
 *  with what those lines carry and the common indent taken off. */
export function excerptOf(
  read: ReadNotation,
  first: number,
  last: number
): ReadNotation {
  const lines = read.code.split('\n').slice(first - 1, last);
  const indent = Math.min(
    ...lines.filter(l => l.trim()).map(l => l.length - l.trimStart().length)
  );
  const shift = (set: ReadonlySet<number>) =>
    new Set(
      [...set].filter(l => l >= first && l <= last).map(l => l - first + 1)
    );
  const marks = new Map<string, number[]>();
  for (const [name, at] of read.marks) {
    const inside = at.filter(l => l >= first && l <= last);
    if (inside.length)
      marks.set(
        name,
        inside.map(l => l - first + 1)
      );
  }
  return {
    code: lines.map(l => l.slice(indent)).join('\n'),
    highlighted: shift(read.highlighted),
    added: shift(read.added),
    removed: shift(read.removed),
    marks,
    notes: read.notes
      .filter(n => n.line >= first && n.line <= last)
      .map((n, i) => ({ ...n, n: i + 1, line: n.line - first + 1 })),
  };
}

/** Languages whose files may carry the site's notation in comments. */
const NOTED = new Set(['ts', 'tsx', 'js', 'jsx', 'mjs', 'css']);

/** A file's text with its notation read out, when its language can
 *  carry the site's notation in comments; as it is otherwise. */
export function readFile(
  text: string,
  lang: string,
  where?: string
): ReadNotation {
  return NOTED.has(lang) ? readNotation(text, where) : plain(text);
}

/** Code that carries no notation, as `readNotation` would give it. */
function plain(code: string): ReadNotation {
  return {
    code,
    highlighted: new Set(),
    added: new Set(),
    removed: new Set(),
    marks: new Map(),
    notes: [],
  };
}
