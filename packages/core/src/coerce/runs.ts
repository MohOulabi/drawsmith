/**
 * A label and its runs, made to agree once an element is read. The label
 * always wins: runs whose text differs are fitted to it (`refitRuns`), or
 * dropped when nothing can be told. Runs with no label give it. Coercion
 * and the ops share this, so a document repaired either way is the same.
 */

import { LIMITS } from '../model/constants';
import {
  hasRunStyle,
  isNormalRuns,
  normalRuns,
  RUN_FIELDS,
  refitRuns,
  runsText,
} from '../model/runs';
import type { TextRun } from '../model/types';
import type { Rec } from './fields';
import type { Notes } from './notes';
import { note } from './notes';

/** The fields of a whole-label run that the element's style says the same
 *  way, for a node's label and a group's title. */
const STYLE_SAYS = [
  'fontWeight',
  'italic',
  'underline',
  'strikethrough',
  'textColor',
  'font',
] as const;

/**
 * Settles each label's runs on `el`, a node, group or edge read from the
 * input, always into their one form. A list kept whole under
 * `meta.$drawsmith` (an item held something this release does not know)
 * stays there as written: lifting reads it against these runs character by
 * character (`runsCover`), so the form this one takes does not matter.
 */
export function fitRuns(
  el: Rec,
  kind: 'node' | 'group' | 'edge',
  notes: Notes,
  path: PropertyKey[]
): void {
  for (const [field, runsField] of RUN_FIELDS) {
    if (kind !== 'edge' && field !== 'label') continue;
    const given = el[runsField] as TextRun[] | undefined;
    if (given === undefined) continue;
    const at = [...path, runsField];
    const say = (
      code: 'converted' | 'dropped-value' | 'refitted-runs',
      m: string
    ) => note(notes, at, code, m);
    const runs = given.filter(r => r.text !== '');
    if (runs.length < given.length)
      say('dropped-value', 'Left out runs with no text.');
    const label = el[field];
    let out: TextRun[] | undefined = runs;
    if (label === undefined) {
      if (runs.length > 0) el[field] = runsText(runs);
    } else if (runsText(runs) !== label) {
      out = refitRuns(runs, label as string);
      say(
        'refitted-runs',
        out
          ? `The runs did not spell "${field}"; fitted them to it by the text the two share.`
          : `The runs did not spell "${field}" and share none of it; left them out.`
      );
    }
    if (out && !isNormalRuns(out)) {
      out = normalRuns(out);
      say(
        'converted',
        'Joined runs that look the same, and moved marks and joiners onto the run of the character they belong to.'
      );
    }
    if (out && !out.some(hasRunStyle)) {
      out = undefined;
      say(
        'dropped-value',
        'No run looks other than its element; left them out.'
      );
    }
    if (out && out.length > LIMITS.textRuns) {
      out = undefined;
      say(
        'dropped-value',
        `A label has at most ${LIMITS.textRuns} runs; left them out.`
      );
    }
    if (out && kind !== 'edge' && out.length === 1)
      out = toStyle(el, out[0] as TextRun, () =>
        say(
          'converted',
          'One look over the whole label is said in style; moved it there.'
        )
      );
    if (out && out.length > 0) el[runsField] = out;
    else delete el[runsField];
  }
}

/** A node's or group's one run over its whole label, its look moved into
 *  the element's style where style says the same. What style cannot say
 *  (a size by share, a link) stays as the one run. */
function toStyle(
  el: Rec,
  run: TextRun,
  told: () => void
): TextRun[] | undefined {
  const moved = STYLE_SAYS.filter(k => run[k] !== undefined);
  if (moved.length === 0) return [run];
  const style: Rec = { ...((el.style as Rec | undefined) ?? {}) };
  const rest: Rec = { ...run };
  for (const k of moved) {
    style[k] = run[k];
    delete rest[k];
  }
  el.style = style;
  told();
  const left = rest as unknown as TextRun;
  return hasRunStyle(left) ? [left] : undefined;
}
