/**
 * Editing a label's runs as plain functions over its text, for an editor's
 * text field and for a host's own: offsets are UTF-16 units of the label,
 * as a string's own indices are. Every result is in the runs' one form
 * (`normalRuns`), with no runs at all when nothing looks other than the
 * element.
 */

import {
  hasRunStyle,
  normalRuns,
  RUN_STYLE_KEYS,
  runStyleAt,
  runStyleOf,
  runsText,
  sliceRuns,
} from '../model/runs';
import type { RunStyle, TextRun } from '../model/types';

/** A label's text and its runs, as an editor holds them. */
export interface RichText {
  /** The whole text. */
  text: string;
  /** Its runs, whose texts joined are `text`. Absent: one look. */
  runs?: TextRun[] | undefined;
}

/** The look over a stretch of a label: each field every character there
 *  shares, and the fields that differ inside it. */
export interface RunStyleOver {
  /** The fields every character of the stretch has the same, where set. */
  style: RunStyle;
  /** The fields some characters of the stretch set differently. */
  mixed: (keyof RunStyle)[];
}

function runsOf(value: RichText): TextRun[] {
  return value.runs && runsText(value.runs) === value.text
    ? value.runs
    : value.text
      ? [{ text: value.text }]
      : [];
}

function done(text: string, runs: TextRun[]): RichText {
  const out = normalRuns(runs);
  return out.some(hasRunStyle) ? { text, runs: out } : { text };
}

/** Each run between `from` and `to` changed by `change`, the rest kept. */
function within(
  value: RichText,
  from: number,
  to: number,
  change: (run: TextRun) => TextRun
): RichText {
  const runs = runsOf(value);
  const n = value.text.length;
  const a = Math.max(0, Math.min(from, to, n));
  const b = Math.min(n, Math.max(from, to, 0));
  if (a === b) return value;
  return done(value.text, [
    ...sliceRuns(runs, 0, a),
    ...sliceRuns(runs, a, b).map(change),
    ...sliceRuns(runs, b, n),
  ]);
}

/** The label with `style` set over `from` up to `to`, each field given
 *  replacing the one there. */
export function setRunStyle(
  value: RichText,
  from: number,
  to: number,
  style: RunStyle
): RichText {
  const set = runStyleOf(style);
  return within(value, from, to, run => ({ ...run, ...set }));
}

/** The label with `keys` of the look cleared over `from` up to `to`, so
 *  those characters take the element's own; every field when `keys` is
 *  absent. */
export function clearRunStyle(
  value: RichText,
  from: number,
  to: number,
  keys: readonly (keyof RunStyle)[] = RUN_STYLE_KEYS
): RichText {
  return within(value, from, to, run => {
    const out = { ...run };
    for (const k of keys) delete out[k];
    return out;
  });
}

/**
 * The label with `from` up to `to` replaced by `insert`: text, which takes
 * the look of the first character it replaces, or where it only adds, of
 * the character before it (after it, at the very start); or runs of their
 * own looks, as a paste brings them.
 */
export function replaceText(
  value: RichText,
  from: number,
  to: number,
  insert: string | readonly TextRun[]
): RichText {
  const runs = runsOf(value);
  const n = value.text.length;
  const a = Math.max(0, Math.min(from, to, n));
  const b = Math.min(n, Math.max(from, to, 0));
  const look = runStyleAt(runs, b > a ? a : a > 0 ? a - 1 : a);
  const added: TextRun[] =
    typeof insert === 'string'
      ? insert
        ? [{ ...look, text: insert }]
        : []
      : insert.filter(r => r.text !== '');
  const text = `${value.text.slice(0, a)}${runsText(added)}${value.text.slice(b)}`;
  return done(text, [
    ...sliceRuns(runs, 0, a),
    ...added,
    ...sliceRuns(runs, b, n),
  ]);
}

/** The look over `from` up to `to`; for an empty stretch, the look typing
 *  there would take. */
export function runStyleOver(
  value: RichText,
  from: number,
  to: number
): RunStyleOver {
  const runs = runsOf(value);
  const a = Math.min(from, to);
  const b = Math.max(from, to);
  const pieces =
    a === b
      ? [{ ...runStyleAt(runs, a > 0 ? a - 1 : a), text: '' }]
      : sliceRuns(runs, a, b);
  const style: Record<string, unknown> = {};
  const mixed: (keyof RunStyle)[] = [];
  for (const key of RUN_STYLE_KEYS) {
    const values = new Set(pieces.map(p => p[key]));
    if (values.size > 1) mixed.push(key);
    else {
      const v = pieces[0]?.[key];
      if (v !== undefined) style[key] = v;
    }
  }
  return { style: style as RunStyle, mixed };
}
