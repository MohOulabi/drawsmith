// @vitest-environment happy-dom
import type { DiagramDoc, Id } from '@drawsmith/core';
import {
  addNode,
  applyOps,
  bringToFront,
  connect,
  createDiagramStore,
  type DiagramStore,
  deleteElements,
  duplicate,
  group,
  moveBy,
  type OpsEvent,
  relabel,
  reorderElement,
  setHidden,
  styleSelection,
  ungroup,
} from '@drawsmith/core/edit';
import { act, cleanup, render } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useDiagramStore } from '../hooks';
import { random, row } from '../hooks/test-root';
import { EditorRoot } from './root';

afterEach(cleanup);

/* A host that holds the document: it applies each event's ops to its own
   copy and passes the result back as `doc`. The same random edits go to a
   plain store beside it, which nothing controls, so any undo step or load
   the round trip added would show as a difference between the two. */

const hostDoc: { current: DiagramDoc | undefined } = { current: undefined };
let hostRenders = 0;

function Host(props: {
  initial: DiagramDoc;
  onStore: (s: DiagramStore) => void;
}) {
  const [doc, setDoc] = useState(props.initial);
  hostDoc.current = doc;
  hostRenders++;
  const onOps = (event: OpsEvent) =>
    setDoc(d => {
      const r = applyOps(d, event.ops);
      if (!r.ok) throw new Error(`the host copy refused ${event.source} ops`);
      return r.doc;
    });
  return (
    <EditorRoot doc={doc} onOps={onOps}>
      <Probe onStore={props.onStore} />
    </EditorRoot>
  );
}

function Probe(props: { onStore: (s: DiagramStore) => void }) {
  props.onStore(useDiagramStore());
  return null;
}

type Step = (store: DiagramStore) => void;

/** A random edit, chosen against the reference store's state and then run
 *  on both stores alike. */
function pick(next: () => number, ref: DiagramStore): Step {
  const { doc } = ref.getState();
  const ids: Id[] = [
    ...doc.nodes.map(n => n.id),
    ...doc.edges.map(e => e.id),
    ...(doc.groups ?? []).map(g => g.id),
  ];
  const any = <T,>(list: readonly T[]): T | undefined =>
    list[Math.floor(next() * list.length)];
  const some = (): Id[] => ids.filter(() => next() < 0.3).slice(0, 4);
  const node = () => any(doc.nodes)?.id ?? 'none';
  const roll = Math.floor(next() * 17);
  switch (roll) {
    case 0: {
      const at = { x: Math.round(next() * 500), y: Math.round(next() * 500) };
      const label = `L${Math.round(next() * 99)}`;
      return s => {
        s.run(addNode, { at, node: { label } });
      };
    }
    case 1: {
      const from = node();
      const to = node();
      return s => {
        s.run(connect, { from, to });
      };
    }
    case 2:
      return s => {
        s.run(deleteElements, {});
      };
    case 3: {
      const id = any(ids) ?? 'none';
      const label = next() < 0.2 ? '' : `T${Math.round(next() * 99)}`;
      return s => {
        s.run(relabel, { id, label });
      };
    }
    case 4: {
      const fill = any(['teal', 'rose', 'amber', null] as const);
      return s => {
        s.run(styleSelection, { style: { fill } });
      };
    }
    case 5: {
      const by = { x: Math.round(next() * 40 - 20), y: 10 };
      return s => {
        s.run(moveBy, { by });
      };
    }
    case 6:
      return s => {
        s.run(group, {});
      };
    case 7:
      return s => {
        s.run(ungroup, {});
      };
    case 8:
      return s => {
        s.run(setHidden, {});
      };
    case 9:
      return s => {
        s.run(duplicate, {});
      };
    case 10:
      return s => {
        s.run(bringToFront, {});
      };
    case 11: {
      const id = node();
      const over = node();
      return s => {
        s.run(reorderElement, { id, over });
      };
    }
    case 12:
      return s => {
        s.undo();
      };
    case 13:
      return s => {
        s.redo();
      };
    case 14: {
      const chosen = some();
      return s => s.select(chosen);
    }
    case 15: {
      const all = next() < 0.5;
      return s => (all ? s.selectAll() : s.clearSelection());
    }
    default: {
      // A drag: a gesture of a few frames, committed or cancelled.
      const frames = 1 + Math.floor(next() * 3);
      const keep = next() < 0.7;
      return s => {
        const g = s.gesture();
        for (let i = 0; i < frames; i++) g.run(moveBy, { by: { x: 5, y: -5 } });
        if (keep) g.commit();
        else g.cancel();
      };
    }
  }
}

function history(store: DiagramStore): { undo: number; redo: number } {
  // Counts the steps by walking them, then walks back.
  let undo = 0;
  while (store.undo()) undo++;
  let redo = 0;
  while (store.redo()) redo++;
  return { undo, redo };
}

describe('a controlled EditorRoot', () => {
  it('stays equal to the store byte for byte over random edits', () => {
    for (const seed of [1, 2]) {
      const initial = row(6);
      let store: DiagramStore | undefined;
      hostRenders = 0;
      render(<Host initial={initial} onStore={s => (store = s)} />);
      const live = store as DiagramStore;
      const load = vi.spyOn(live, 'load');
      const ref = createDiagramStore({ doc: initial });
      const next = random(seed);
      const STEPS = 500;
      hostRenders = 0;
      let changed = 0;
      for (let i = 0; i < STEPS; i++) {
        const step = pick(next, ref);
        const before = ref.getState().version;
        step(ref);
        if (ref.getState().version !== before) changed++;
        act(() => step(live));
        const mine = JSON.stringify(hostDoc.current);
        expect(mine, `seed ${seed}, step ${i}`).toBe(
          JSON.stringify(live.getState().doc)
        );
        expect(mine).toBe(JSON.stringify(ref.getState().doc));
        expect(live.getState().canUndo).toBe(ref.getState().canUndo);
        expect(live.getState().canRedo).toBe(ref.getState().canRedo);
        expect(live.getState().selection).toEqual(ref.getState().selection);
      }
      // The edits do change the document, most of the time.
      expect(changed).toBeGreaterThan(STEPS / 2);
      expect(load).not.toHaveBeenCalled();
      // At most one host render per step: no loop between EditorRoot and host.
      expect(hostRenders).toBeLessThanOrEqual(STEPS);
      const steps = history(ref);
      let walked: { undo: number; redo: number } | undefined;
      act(() => {
        walked = history(live);
      });
      expect(walked).toEqual(steps);
      expect(steps.undo + steps.redo).toBeGreaterThan(10);
      expect(JSON.stringify(hostDoc.current)).toBe(
        JSON.stringify(live.getState().doc)
      );
      cleanup();
    }
  });
});
