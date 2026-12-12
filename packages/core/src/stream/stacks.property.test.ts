import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { mulberry32 } from '../coerce/test-docs';
import * as C from '../commands';
import { fromMermaid } from '../mermaid';
import type { DiagramDoc, Id } from '../model/types';
import { createDiagramStore, type OpenStep } from '../store/store';
import { mergeArriving, startBase } from './merge';

// Every corpus timeline and journey written in line by line while a person
// drags events and tasks: within their period or stage, and into another.
// However the person moved things, each stack holds the members the text
// gave it and the person left alone in the order the text gives them, and
// what the text adds to a stack follows the members before it in the text
// that are still there, never one the person took elsewhere.

const CORPUS = join(__dirname, '../../../../corpus/mermaid');

const START: DiagramDoc = { version: 1, nodes: [], edges: [] };

/** True when the run wrote something and reached the check. */
function replay(text: string, seed: number): boolean {
  const rand = mulberry32(seed);
  const int = (n: number) => Math.floor(rand() * n);
  const store = createDiagramStore({ doc: START });
  let base = startBase(START);
  let w: OpenStep | null = null;
  const moved = new Set<Id>();
  const doc = () => store.getState().doc;

  /** The groups that stack nodes. */
  const stacks = (): Id[] =>
    (doc().groups ?? [])
      .filter(g => doc().nodes.some(n => n.group === g.id))
      .map(g => g.id);

  function person(): void {
    const members = doc().nodes.filter(n => n.group !== undefined);
    const node = members[int(members.length)];
    const all = stacks();
    const into = all[int(all.length)];
    if (!node || into === undefined) return;
    const count = doc().nodes.filter(n => n.group === into).length;
    const out = store.run(C.setGroup, {
      ids: [node.id],
      group: into,
      index: int(count + 1),
    });
    if (out.ok && out.changed) moved.add(node.id);
  }

  for (const [i, line] of text.split('\n').entries()) {
    const read = fromMermaid(
      text
        .split('\n')
        .slice(0, i + 1)
        .join('\n'),
      { streaming: true }
    );
    if (read.status === 'ok') {
      const r = mergeArriving(doc(), read.doc, base, {
        held: new Set(),
        named: w?.named() ?? new Set(),
        actedOn: w?.named(false) ?? new Set(),
      });
      base = r.base;
      if (r.ops.length > 0) {
        w ??= store.stream();
        const out = w.apply(r.ops);
        if (!out.ok) throw new Error(`line ${i + 1} (${line}): ${out.reason}`);
      }
    }
    if (rand() < 0.5) person();
  }
  if (!w) return false;

  const whole = fromMermaid(text);
  if (whole.status !== 'ok') return false;
  const canvasId = (t: Id): Id | undefined => base.ids.get(t);
  /** Each text node's place in the text and the stack the text gives it. */
  const textAt = new Map<Id, number>();
  const textGroup = new Map<Id, Id | undefined>();
  whole.doc.nodes.forEach((n, i) => {
    const id = canvasId(n.id);
    if (id === undefined) return;
    textAt.set(id, i);
    textGroup.set(id, n.group === undefined ? undefined : canvasId(n.group));
  });
  for (const g of stacks()) {
    const kept = doc()
      .nodes.filter(n => n.group === g && !moved.has(n.id) && textAt.has(n.id))
      .map(n => n.id);
    for (const id of kept) expect(textGroup.get(id), id).toBe(g);
    const order = kept.map(id => textAt.get(id) as number);
    expect(order, `stack ${g}`).toEqual([...order].sort((a, b) => a - b));
  }
  return true;
}

describe('timelines and journeys written in while a person moves members', () => {
  for (const kind of ['timeline', 'journey'])
    for (const file of readdirSync(join(CORPUS, kind)).filter(f =>
      f.endsWith('.mmd')
    ))
      it(`keeps the text's order in every stack for ${kind}/${file} over 48 seeded runs`, () => {
        const text = readFileSync(join(CORPUS, kind, file), 'utf8');
        let checked = 0;
        for (let seed = 1; seed <= 48; seed++) {
          try {
            if (replay(text, seed)) checked++;
          } catch (error) {
            throw new Error(`seed ${seed}: ${(error as Error).message}`);
          }
        }
        expect(checked).toBe(48);
      });
});
