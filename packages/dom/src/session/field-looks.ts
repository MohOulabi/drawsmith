// A label's runs as a text field shows them: each look resolved to the CSS
// value the drawing gives it, so a binding never has to know a palette key
// or a font key. Sizes are at the field's scale, which grows past the
// drawing's when the view is zoomed far out.

import {
  FONT_KEYS,
  PALETTE_KEYS,
  type RunStyle,
  type TextRun,
} from '@drawsmith/core';
import type { FieldRun } from './field';

const PALETTE: ReadonlySet<string> = new Set(PALETTE_KEYS);
const FONTS: ReadonlySet<string> = new Set(FONT_KEYS);

/** What the element's own style says of the lines on its words. */
export interface FieldBase {
  underline?: boolean | undefined;
  strikethrough?: boolean | undefined;
}

/** A colour as CSS: a palette key as its theme variable, a hex colour as
 *  written. */
function cssColor(c: string): string {
  return PALETTE.has(c) ? `var(--drawsmith-${c})` : c;
}

/** A font name as CSS: a theme key as its stack's variable, a family as
 *  written; undefined for the element's own. */
function cssFamily(f: string): string | undefined {
  if (f === 'sans') return 'var(--drawsmith-font)';
  return FONTS.has(f) ? `var(--drawsmith-font-${f})` : f;
}

/** One run's look as CSS. `size` is the field's font size, in canvas
 *  units. */
function lookOf(
  run: RunStyle,
  size: number,
  base: FieldBase
): Omit<FieldRun, 'text'> {
  const out: Omit<FieldRun, 'text'> = {};
  if (run.textColor !== undefined) out.color = cssColor(run.textColor);
  if (run.font !== undefined) {
    const family = cssFamily(run.font);
    if (family !== undefined) out.fontFamily = family;
  }
  if (run.fontScale !== undefined)
    out.fontSize = Math.round(size * run.fontScale * 100) / 100;
  if (run.fontWeight !== undefined) out.fontWeight = run.fontWeight;
  if (run.italic !== undefined) out.italic = run.italic;
  const underline = run.underline ?? base.underline;
  const strikethrough = run.strikethrough ?? base.strikethrough;
  if (underline) out.underline = true;
  if (strikethrough) out.strikethrough = true;
  if (run.link !== undefined) out.link = run.link;
  return out;
}

/**
 * The runs of a label as a field shows them, at a field font `size`; null
 * for a label in one look.
 */
export function fieldLooks(
  runs: readonly TextRun[] | undefined,
  size: number,
  base: FieldBase = {},
  joins: ReadonlySet<number> = new Set()
): FieldRun[] | null {
  if (!runs || runs.length === 0) return null;
  let at = 0;
  let total = 0;
  for (const r of runs) total += r.text.length;
  return runs.map(r => {
    const out: FieldRun = { text: r.text, ...lookOf(r, size, base) };
    const end = at + r.text.length;
    const before = at > 0 && joins.has(at);
    const after = end < total && joins.has(end);
    if (before || after)
      out.join = before && after ? 'both' : before ? 'before' : 'after';
    at = end;
    return out;
  });
}

/** The offsets of a laid out label's text where a joiner is drawn: where
 *  an Arabic letter joins across a change of face. */
export function joinsOf(block: {
  runs?: readonly (readonly { text: string; join?: string }[])[];
  starts?: readonly number[];
}): Set<number> {
  const out = new Set<number>();
  block.runs?.forEach((line, i) => {
    let at = block.starts?.[i] ?? 0;
    for (const r of line) {
      at += r.text.length;
      if (r.join === 'after' || r.join === 'both') out.add(at);
    }
  });
  return out;
}
