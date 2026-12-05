/* Counting the messages of one sequence diagram. A document counts every
   message it holds, in `edges` order (`messageRange`, `createAt`,
   `destroyAt` and a section's `at` are such indices); a person counts the
   messages of the diagram in front of them. These turn one into the
   other, for the commands that edit the parts of a sequence diagram
   pinned to its messages. Not exported from the package. */

import type { DiagramDoc, DiagramNode, Id } from '../model/types';
import type { Op } from '../ops/types';
import type { SequenceParts } from './sequence';

/** The document index of each message of `seq`, in time order. */
export function turnsOf(doc: DiagramDoc, seq: SequenceParts): number[] {
  const ids = new Set(seq.messages.map(m => m.id));
  const out: number[] = [];
  let k = 0;
  for (const e of doc.edges) {
    if (e.variant !== 'message') continue;
    if (ids.has(e.id)) out.push(k);
    k++;
  }
  return out;
}

/** The document index of message `id`, or -1 when it is not a message. */
export function indexOfMessage(doc: DiagramDoc, id: Id): number {
  let k = 0;
  for (const e of doc.edges) {
    if (e.variant !== 'message') continue;
    if (e.id === id) return k;
    k++;
  }
  return -1;
}

/** How many of the diagram's messages come before document index `k`: the
 *  turn of a message, or of the place just after the last. */
export function turnAt(turns: readonly number[], k: number): number {
  let t = 0;
  while (t < turns.length && (turns[t] as number) < k) t++;
  return t;
}

/** The document index of turn `t`: its message, or one past the last
 *  message of the diagram for the place after it. */
export function indexAt(turns: readonly number[], t: number): number {
  const at = turns[t];
  if (at !== undefined) return at;
  const last = turns.at(-1);
  return last === undefined ? 0 : last + 1;
}

/** `n` kept to whole numbers from `low` to `high`. */
export function clampTurn(n: number, low: number, high: number): number {
  if (!Number.isFinite(n)) return low;
  return Math.max(low, Math.min(high, Math.round(n)));
}

/** The update that writes `set` and clears `unset` on `node`, leaving out
 *  what it holds already; null when nothing changes. */
export function changeOp(
  node: DiagramNode,
  set: Record<string, unknown>,
  unset: readonly string[] = []
): Op | null {
  const rec = node as unknown as Record<string, unknown>;
  const s: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(set))
    if (JSON.stringify(rec[k]) !== JSON.stringify(v)) s[k] = v;
  const u = unset.filter(k => rec[k] !== undefined);
  if (Object.keys(s).length === 0 && u.length === 0) return null;
  return {
    op: 'update',
    id: node.id,
    ...(Object.keys(s).length > 0 ? { set: s } : {}),
    ...(u.length > 0 ? { unset: u } : {}),
  };
}
