/**
 * The rules a label's runs keep, said once: what a run's look is, where a
 * run may start, the one form a list of runs takes, and how runs are
 * fitted to a label whose text changed. Coercion, the ops and the editing
 * functions all use these, so a list of runs means the same everywhere.
 */

import type { RunStyle, TextRun } from './types';

/** The fields of a run's look, in the order they are written. */
export const RUN_STYLE_KEYS: readonly (keyof RunStyle)[] = [
  'fontWeight',
  'italic',
  'underline',
  'strikethrough',
  'textColor',
  'fontScale',
  'font',
  'link',
];

/** The label fields that may carry runs, each with its runs field. */
export const RUN_FIELDS: readonly (readonly [string, string])[] = [
  ['label', 'labelRuns'],
  ['fromLabel', 'fromLabelRuns'],
  ['toLabel', 'toLabelRuns'],
];

/** A run's look, without its text. */
export function runStyleOf(run: RunStyle): RunStyle {
  const out: Record<string, unknown> = {};
  for (const key of RUN_STYLE_KEYS)
    if (run[key] !== undefined) out[key] = run[key];
  return out as RunStyle;
}

/** Whether two looks are the same. */
export function sameRunStyle(a: RunStyle, b: RunStyle): boolean {
  return RUN_STYLE_KEYS.every(key => a[key] === b[key]);
}

/** Whether a run looks other than its element: some field of its look is
 *  set. */
export function hasRunStyle(run: RunStyle): boolean {
  return RUN_STYLE_KEYS.some(key => run[key] !== undefined);
}

/** The text of runs, joined. */
export function runsText(runs: readonly TextRun[]): string {
  let s = '';
  for (const r of runs) s += r.text;
  return s;
}

/** True for a character a run may not start with: the second half of a
 *  surrogate pair, a combining mark, a joiner, or a variation selector.
 *  Each belongs to the character before it, so it takes that one's look.
 *  The rule reads the text alone, the same in every engine. */
function clings(text: string, at: number): boolean {
  const c = text.charCodeAt(at);
  return (
    (c >= 0xdc00 && c <= 0xdfff) ||
    c === 0x200d ||
    (c >= 0xfe00 && c <= 0xfe0f) ||
    /\p{M}/u.test(String.fromCodePoint(text.codePointAt(at) ?? 0)) ||
    // the variation selectors past the first plane, as a pair
    (c === 0xdb40 &&
      text.charCodeAt(at + 1) >= 0xdd00 &&
      text.charCodeAt(at + 1) <= 0xddef)
  );
}

/**
 * Runs in their one form: no empty run, every run starting on a character
 * that may start one (what clings to the character before moves back with
 * it), and no two neighbours with the same look.
 */
export function normalRuns(runs: readonly TextRun[]): TextRun[] {
  const out: TextRun[] = [];
  for (const run of runs) {
    let text = run.text;
    const last = out[out.length - 1];
    if (last) {
      let k = 0;
      while (k < text.length && clings(text, k)) k++;
      if (k > 0) {
        last.text += text.slice(0, k);
        text = text.slice(k);
      }
    }
    if (text === '') continue;
    const piece = { ...run, text };
    if (last && sameRunStyle(last, piece)) last.text += text;
    else out.push(piece);
  }
  return out;
}

/** Each character's run of `runs` with its text taken off, a character
 *  that clings to the one before taking that one's. Every field of the run
 *  is held, those this release does not know too. */
function looksByCharacter(runs: readonly TextRun[]): Record<string, unknown>[] {
  const text = runsText(runs);
  const out: Record<string, unknown>[] = [];
  for (const run of runs) {
    const { text: own, ...look } = run as TextRun & Record<string, unknown>;
    for (let k = 0; k < own.length; k++) {
      const at = out.length;
      out.push(at > 0 && clings(text, at) ? (out[at - 1] as never) : look);
    }
  }
  return out;
}

/**
 * True when runs `a` spell what runs `b` spell and give each character
 * every field of the look `b` gives it, with the same value (`a` may give
 * more). `b` undefined gives every character no look. The runs are read
 * character by character, so it holds whatever form each list is in:
 * runs joined or cut apart, marks on their own run or on the one before.
 */
export function runsCover(
  a: readonly TextRun[],
  b: readonly TextRun[] | undefined,
  text: string
): boolean {
  if (runsText(a) !== text || (b && runsText(b) !== text)) return false;
  if (!b) return true;
  const have = looksByCharacter(a);
  const want = looksByCharacter(b);
  return want.every((look, i) => {
    const got = have[i] as Record<string, unknown>;
    return Object.keys(look).every(k => got[k] === look[k]);
  });
}

/** Whether runs are in their one form, as `normalRuns` gives it. */
export function isNormalRuns(runs: readonly TextRun[]): boolean {
  const n = normalRuns(runs);
  return (
    n.length === runs.length && n.every((r, i) => r.text === runs[i]?.text)
  );
}

/** The runs covering `from` up to `to` of their text, cut at both ends. */
export function sliceRuns(
  runs: readonly TextRun[],
  from: number,
  to: number
): TextRun[] {
  const out: TextRun[] = [];
  let at = 0;
  for (const run of runs) {
    const end = at + run.text.length;
    const a = Math.max(from, at);
    const b = Math.min(to, end);
    if (a < b) out.push({ ...run, text: run.text.slice(a - at, b - at) });
    at = end;
  }
  return out;
}

/** The look of the character at `at` of the runs' text, or of the last
 *  one when `at` is past the end. */
export function runStyleAt(runs: readonly TextRun[], at: number): RunStyle {
  let start = 0;
  for (const run of runs) {
    start += run.text.length;
    if (at < start) return runStyleOf(run);
  }
  const last = runs[runs.length - 1];
  return last ? runStyleOf(last) : {};
}

/** Moves `at` off the middle of a surrogate pair, towards `step`. */
function whole(text: string, at: number, step: -1 | 1): number {
  const c = text.charCodeAt(at);
  return at > 0 && at < text.length && c >= 0xdc00 && c <= 0xdfff
    ? at + step
    : at;
}

/**
 * Runs fitted to `text`, a new text of the label they were cut from. The
 * text the two share at the start and at the end keeps its runs. What lies
 * between is the new text in the place of the old, in the look of the
 * first character it replaced, or, where it only adds, of the character
 * before it (after it, at the very start). Gives undefined when the new
 * text shares nothing with the old and the old had more than one look,
 * since then no look can be told for any of it, and when the result has
 * no look other than its element's.
 */
export function refitRuns(
  runs: readonly TextRun[],
  text: string
): TextRun[] | undefined {
  const old = runsText(runs);
  let out: TextRun[];
  if (old === text) out = runs.map(r => ({ ...r }));
  else {
    const n = Math.min(old.length, text.length);
    let p = 0;
    while (p < n && old.charCodeAt(p) === text.charCodeAt(p)) p++;
    p = whole(old, p, -1);
    let s = 0;
    while (
      s < n - p &&
      old.charCodeAt(old.length - 1 - s) ===
        text.charCodeAt(text.length - 1 - s)
    )
      s++;
    s = old.length - whole(old, old.length - s, 1);
    if (p === 0 && s === 0 && runs.length > 1) return undefined;
    const end = old.length - s;
    const look = runStyleAt(runs, end > p ? p : p > 0 ? p - 1 : p);
    const added = text.slice(p, text.length - s);
    out = [
      ...sliceRuns(runs, 0, p),
      ...(added ? [{ ...look, text: added }] : []),
      ...sliceRuns(runs, end, old.length),
    ];
  }
  out = normalRuns(out);
  return out.some(hasRunStyle) ? out : undefined;
}

/** The fields of a run's look an element's style says the same way. */
export const STYLE_SAYS: readonly (keyof RunStyle)[] = [
  'fontWeight',
  'italic',
  'underline',
  'strikethrough',
  'textColor',
  'font',
];

/**
 * A node's or group's runs in their one form, with a look over the whole
 * label moved into its style: what a reader writes, so the document it
 * makes is one `coerceDoc` keeps as it is. Changes `el` in place.
 */
export function wholeRunsToStyle(el: {
  labelRuns?: TextRun[];
  style?: object;
}): void {
  const runs = el.labelRuns;
  if (runs?.length !== 1) return;
  const run = runs[0] as TextRun;
  const style: Record<string, unknown> = { ...(el.style ?? {}) };
  const rest: Record<string, unknown> = { ...run };
  for (const k of STYLE_SAYS)
    if (run[k] !== undefined) {
      style[k] = run[k];
      delete rest[k];
    }
  if (Object.keys(style).length > 0) el.style = style;
  if (hasRunStyle(rest as RunStyle))
    el.labelRuns = [rest as unknown as TextRun];
  else delete el.labelRuns;
}
