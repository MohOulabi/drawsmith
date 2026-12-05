/* Which lines may be made, as one answer: the editor's own `canConnect`,
   then the `canConnect` of each kind given whose unit holds an end of the
   line. The store's commands and the editing session's gestures ask what
   this gives, so a kind's rule is obeyed wherever a line is made. */

import type { Kind } from '../kinds/kind';
import { unitHolding } from '../kinds/unit';
import type { DiagramDoc, Id } from '../model/types';
import { type Answer, askCanConnect, type CanConnect } from './policy';

/** The rules made so far, by the kinds list and then by the editor's own
 *  rule, so the same two give the same function every time. */
const MADE = new WeakMap<
  readonly Kind[],
  Map<CanConnect | undefined, CanConnect>
>();

/** A no as an answer, with the reason when there is one. */
function no(reason: string): Answer {
  return { allowed: false, reason: reason || undefined };
}

/** Whether the element `id` of `doc` lies in a unit of `kind`. */
function lies(
  doc: DiagramDoc,
  kinds: readonly Kind[],
  kind: Kind,
  id: Id
): boolean {
  return unitHolding(doc, kinds, kind, [id]) !== undefined;
}

/**
 * The rule a line is made by: `own`, the editor's `canConnect`, asked
 * first, then the `canConnect` of each kind of `kinds` whose unit holds
 * one of the line's ends, in list order, the first no being the answer.
 * Each is asked as `askCanConnect` asks, so one that throws counts as
 * yes. `own` itself when no kind brings a rule, and undefined when
 * neither the editor nor a kind has one, so nothing is asked. The same
 * `own` and the same list give the same function.
 */
export function connectRuleOf(
  own: CanConnect | undefined,
  kinds: readonly Kind[] | undefined
): CanConnect | undefined {
  if (!Array.isArray(kinds)) return own;
  const asking = kinds.filter(k => typeof k?.canConnect === 'function');
  if (asking.length === 0) return own;
  let made = MADE.get(kinds);
  if (!made) {
    made = new Map();
    MADE.set(kinds, made);
  }
  const known = made.get(own);
  if (known) return known;
  const rule: CanConnect = question => {
    if (own) {
      const said = askCanConnect(own, question);
      if (said !== true) return no(said);
    }
    const { doc, from, to } = question;
    for (const kind of asking) {
      if (!lies(doc, kinds, kind, from.id) && !lies(doc, kinds, kind, to.id))
        continue;
      const said = askCanConnect(kind.canConnect as CanConnect, question);
      if (said !== true) return no(said);
    }
    return true;
  };
  made.set(own, rule);
  return rule;
}
