/* Folding in a host's kind, and a walk between its things: a command of
   the kind hides what is folded and its look counts it, and a command
   that gives only a selection selects without a step. */

import { describe, expect, it } from 'vitest';
import type { DiagramDoc, DiagramNode } from '../model/types';
import type { Op } from '../ops/types';
import { runCommand } from '../parts/commands';
import { renderDiagram } from '../render';
import { createDiagramStore } from '../store/store';
import type { KindCommand } from './commands';
import { defineKind, type Kind } from './kind';
import { EDITED_TIMELINE, timelineDoc } from './test-timeline';

const folded = (n: DiagramNode): number =>
  typeof n.meta?.folded === 'number' ? n.meta.folded : 0;

/** Folds the selected event: every event after it is hidden and counted
 *  on it. Run again on a folded event, it shows them. */
const fold: KindCommand = {
  run({ unit }) {
    const at = unit.nodes.findIndex(n => n.id === unit.selection[0]);
    const node = unit.nodes[at];
    if (!node) return { ops: [] };
    const after = unit.nodes.slice(at + 1);
    const open = folded(node) > 0;
    const ops: Op[] = after.map(n => ({
      op: 'update',
      id: n.id,
      set: { hidden: open ? undefined : true },
    }));
    ops.push({
      op: 'update',
      id: node.id,
      set: { meta: { ...node.meta, folded: open ? 0 : after.length } },
    });
    return { ops };
  },
};

/** Selects the event after the selected one. */
const next: KindCommand = {
  run({ unit }) {
    const at = unit.nodes.findIndex(n => n.id === unit.selection[0]);
    const to = unit.nodes[at + 1];
    return to ? { ops: [], select: [to.id] } : { ops: [] };
  },
};

const FOLDING: Kind = defineKind({
  extends: EDITED_TIMELINE,
  name: EDITED_TIMELINE.name,
  words: { fold: 'Fold', next: 'Next event' },
  commands: { fold, next },
  keys: { Space: 'fold', ArrowRight: 'next' },
  look: node => (folded(node) > 0 ? { count: folded(node) } : undefined),
});
const KINDS = [FOLDING];
const FOLD = 'custom:timeline/fold';
const NEXT = 'custom:timeline/next';

async function drawn(doc: DiagramDoc): Promise<string> {
  const out = await renderDiagram(doc, { kinds: KINDS });
  if (out.status !== 'ok') throw new Error(out.status);
  return out.svg;
}

describe('folding in a host’s kind', () => {
  it('hides what its command folds and counts it by its look', async () => {
    const store = createDiagramStore({ doc: timelineDoc(), kinds: KINDS });
    store.select(['founded']);
    const out = runCommand(store, undefined, FOLD);
    expect(out.ok && out.changed).toBe(true);
    const doc = store.getState().doc;
    expect(doc.nodes.map(n => n.hidden === true)).toEqual([false, true, true]);
    const svg = await drawn(doc);
    expect(svg).toContain('data-drawsmith-id="founded"');
    expect(svg).not.toContain('data-drawsmith-id="launch"');
    expect(svg).not.toContain('data-drawsmith-id="today"');
    // The two events folded away, counted beside the one that holds them.
    expect(svg).toMatch(/>2</);
    // No line is drawn to an event that is not.
    expect(svg).not.toContain('data-drawsmith-kind="edge"');
  });

  it('shows them again by the same command, and by undo', async () => {
    const store = createDiagramStore({ doc: timelineDoc(), kinds: KINDS });
    const open = await drawn(store.getState().doc);
    store.select(['founded']);
    runCommand(store, undefined, FOLD);
    runCommand(store, undefined, FOLD);
    const again = store.getState().doc;
    expect(again.nodes.some(n => n.hidden)).toBe(false);
    expect(await drawn({ ...again, nodes: again.nodes.map(bare) })).toBe(open);
    store.undo();
    store.undo();
    expect(store.getState().doc).toEqual(timelineDoc());
  });
});

/** A node without what folding wrote on it. */
function bare(n: DiagramNode): DiagramNode {
  const { meta: _meta, ...rest } = n;
  return rest;
}

describe('a command of a kind that gives only a selection', () => {
  it('selects, storing no step and leaving the document as it is', () => {
    const store = createDiagramStore({ doc: timelineDoc(), kinds: KINDS });
    const doc = store.getState().doc;
    store.select(['founded']);
    const out = runCommand(store, undefined, NEXT);
    expect(out).toMatchObject({ ok: true, changed: false });
    expect(store.getState().selection).toEqual(['launch']);
    expect(store.getState().doc).toBe(doc);
    expect(store.getState().canUndo).toBe(false);
  });
});
