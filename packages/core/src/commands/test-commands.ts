/* Test support for commands: run one as a pure function, and through a
   store with undo and redo. Nothing in the package entry imports this. */

import { expect } from 'vitest';

import type { DiagramDoc, Id } from '../model/types';
import { applyOps } from '../ops/apply';
import { validateDoc } from '../schema/validate';
import { type PolicyRefusal, policyRefusal } from '../store/gate';
import { createDiagramStore } from '../store/store';
import { contextFor } from './model';
import type { Ability } from './policy';
import type { Command, CommandContext, CommandResult } from './types';

/** A document from a loose literal. */
export function doc(d: Record<string, unknown>): DiagramDoc {
  return { version: 1, nodes: [], edges: [], ...d } as DiagramDoc;
}

/** Runs `command` without a store and returns its ops, the selection and
 *  the row it asks for and the document they make, which must be
 *  valid. */
export function pure<A>(
  before: DiagramDoc,
  command: Command<A>,
  args: A,
  ctx: Partial<Omit<CommandContext, 'doc'>> = {}
): CommandResult & { doc: DiagramDoc } {
  const result = command(contextFor(before, ctx), args);
  const r = applyOps(before, result.ops);
  if (!r.ok) throw new Error(`refused: ${JSON.stringify(r.issue)}`);
  const valid = validateDoc(r.doc);
  expect(valid.ok ? [] : valid.issues).toEqual([]);
  return { ...result, doc: r.doc };
}

/** Runs `command` in a store with `selection`, then checks that undo puts
 *  back the document's bytes and the selection, and redo the result.
 *  Returns the document and selection after the command. */
export function undoable<A>(
  before: DiagramDoc,
  command: Command<A>,
  args: A,
  selection: readonly Id[] = [],
  entered: Id | null = null
): { doc: DiagramDoc; selection: readonly Id[] } {
  const store = createDiagramStore({ doc: before });
  store.select(selection, { entered });
  const start = store.getState();
  const outcome = store.run(command, args);
  expect(outcome).toMatchObject({ ok: true, changed: true });
  const after = store.getState();
  const text = JSON.stringify(after.doc);
  expect(store.undo()).toBe(true);
  expect(JSON.stringify(store.getState().doc)).toBe(JSON.stringify(before));
  expect(store.getState().selection).toEqual(start.selection);
  expect(store.redo()).toBe(true);
  expect(JSON.stringify(store.getState().doc)).toBe(text);
  expect(store.getState().selection).toEqual(after.selection);
  return { doc: after.doc, selection: after.selection };
}

/** Why the store refuses `command` with `args` on `before` while the
 *  switch `ability` is off, as `store.run` asks: null when it may run. */
export function refusedWith<A>(
  before: DiagramDoc,
  command: Command<A>,
  args: A,
  ability: Ability
): PolicyRefusal | null {
  const ctx = contextFor(before, {
    policy: { abilities: { [ability]: false } },
  });
  return policyRefusal(ctx, command, args);
}
