/**
 * What every PlantUML type's reader shares: walking the lines, the lines
 * every type may hold (titles, legends, direction, `hide`), and skipping a
 * block to its closing word.
 */
import type { Span } from '../mermaid-parser';
import type { Direction } from '../model/types';
import type { Line } from './source';
import type { Skin, StyleNotes } from './style';
import type { PlantUMLWarningCode, Say } from './warnings';

/** A reader's walk over the diagram's lines. */
export interface Walk {
  say: Say;
  styled: StyleNotes;
  skin: Skin;
  lines: Line[];
  /** The index of the next line. */
  i: number;
  /** From `left to right direction`. */
  direction?: Direction;
  /** Features already said once, by kind. */
  said: Set<string>;
}

export function walk(
  lines: Line[],
  say: Say,
  styled: StyleNotes,
  skin: Skin
): Walk {
  return { say, styled, skin, lines, i: 0, said: new Set() };
}

/** The next line, moving past it. */
export function next(w: Walk): Line | undefined {
  return w.lines[w.i++];
}

/** Says something once for its kind. */
export function once(
  w: Walk,
  kind: string,
  code: PlantUMLWarningCode,
  message: string,
  at: Span
): void {
  if (w.said.has(kind)) return;
  w.said.add(kind);
  w.say(code, 'info', message, at);
}

/**
 * Moves past the lines up to one matching `end`, giving them back. With no
 * such line, every line to the end is taken and the block is said to be
 * unclosed.
 */
export function until(
  w: Walk,
  end: RegExp,
  opened: Line,
  what: string
): Line[] {
  const body: Line[] = [];
  for (;;) {
    const line = next(w);
    if (!line) {
      w.say(
        'unclosed-block',
        'info',
        `The ${what} is never closed; it was closed at the end of the diagram.`,
        opened.span
      );
      return body;
    }
    if (end.test(line.text)) return body;
    body.push(line);
  }
}

const BLOCKS: [RegExp, RegExp, string][] = [
  [/^title\s*$/i, /^end\s*title\b/i, 'title'],
  [/^(?:left|right|center)?\s*header\s*$/i, /^end\s*header\b/i, 'header'],
  [/^(?:left|right|center)?\s*footer\s*$/i, /^end\s*footer\b/i, 'footer'],
  [
    /^legend\b(?!.*:)(?:\s+(?:left|right|top|bottom|center))*\s*$/i,
    /^end\s*legend\b/i,
    'legend',
  ],
];

/**
 * Reads a line every type may hold. True when it was one: the caller
 * moves on.
 */
export function shared(w: Walk, line: Line): boolean {
  const t = line.text;
  for (const [open, close, what] of BLOCKS)
    if (open.test(t)) {
      until(w, close, line, what);
      w.say(
        'unsupported-feature',
        'info',
        `The ${what} is not drawn: the document has no place for it.`,
        line.span
      );
      return true;
    }
  const m =
    /^(title|caption|(?:left|right|center)?\s*header|(?:left|right|center)?\s*footer|legend)\b\s*:?\s*(.*)$/i.exec(
      t
    );
  if (m) {
    w.say(
      'unsupported-feature',
      'info',
      `The ${(m[1] as string).trim().toLowerCase()} "${(m[2] as string).slice(0, 60)}" is not drawn: the document has no place for it.`,
      line.span
    );
    return true;
  }
  if (/^left\s+to\s+right\s+direction$/i.test(t)) {
    w.direction = 'LR';
    return true;
  }
  if (/^top\s+to\s+bottom\s+direction$/i.test(t)) {
    w.direction = 'TB';
    return true;
  }
  if (/^(?:hide|show|remove|restore)\b/i.test(t)) {
    w.say(
      'unsupported-feature',
      'info',
      `"${t.slice(0, 60)}" was not applied: everything read is drawn.`,
      line.span
    );
    return true;
  }
  if (
    /^(?:scale|skin|allow_?mixing|set\s+\w+|mainframe|newpage|page\s+\d)\b/i.test(
      t
    )
  ) {
    w.say(
      'unsupported-feature',
      'info',
      /^newpage|^page/i.test(t)
        ? 'A new page starts here; the document holds the pages as one diagram.'
        : `"${t.slice(0, 60)}" is not kept: the document has no place for it.`,
      line.span
    );
    return true;
  }
  return false;
}

/** The warning for a line a reader does not understand. */
export function invalid(w: Walk, line: Line, kind: string): void {
  w.say(
    'invalid-line',
    'warning',
    `Line ${line.span.line} is not a statement of ${/^[aeiou]/.test(kind) ? 'an' : 'a'} ${kind} diagram this reader knows, so it was skipped.`,
    line.span
  );
}

/** A PlantUML name: an identifier, or text in double quotes. */
export const NAME: string = String.raw`(?:"[^"]*"|[\p{L}\p{N}_$][\p{L}\p{N}_$.]*)`;
