import { describe, expect, it } from 'vitest';

import { contextFor } from '../commands/model';
import { doc } from '../commands/test-commands';
import type { Command } from '../commands/types';
import {
  BUILTIN_COMMANDS,
  type CommandEntry,
  commandRegistry,
  runCommand,
} from '../parts/commands';
import { policyRefusal } from './gate';
import { createDiagramStore } from './store';

/* A host's command and the switches: one that says what it needs is
   refused as the built-in command its switch governs is, with the same
   reason, and one that says nothing runs under every switch, kept only by
   read-only. */

const PICTURE = doc({
  nodes: [
    { id: 'a', x: 0, y: 0, w: 100, h: 40, label: 'A' },
    { id: 'b', x: 200, y: 0, w: 100, h: 40, label: 'B' },
  ],
});

/** Moves node `a` ten units right and gives it new words. */
const shove: Command<never> = () => ({
  ops: [{ op: 'update', id: 'a', set: { x: 10, label: 'Moved' } }],
});

const SILENT: CommandEntry = { name: 'custom:shove', run: shove };
const MOVES: CommandEntry = { ...SILENT, needs: ['move'] };
const MOVES_AND_EDITS: CommandEntry = {
  ...SILENT,
  needs: ['editText', 'move'],
};

const moveBy = BUILTIN_COMMANDS.moveBy as Command<unknown>;
const BY = { ids: ['a'], by: { x: 10, y: 0 } };

describe("a host's command and the switches", () => {
  it('is refused as the built-in command its switch governs is', () => {
    const store = createDiagramStore({
      doc: PICTURE,
      abilities: { move: false },
    });
    const st = store.getState();
    const ctx = contextFor(st.doc, { policy: st.policy });
    const builtin = policyRefusal(ctx, moveBy, BY);
    expect(builtin).toEqual({ by: 'ability', ability: 'move' });
    expect(policyRefusal(ctx, shove, undefined, MOVES.needs)).toEqual(builtin);

    expect(runCommand(store, [MOVES], 'custom:shove')).toMatchObject({
      ok: true,
      changed: false,
    });
    expect(store.getState().doc).toEqual(PICTURE);
  });

  it('runs once every switch it needs is on', () => {
    const store = createDiagramStore({
      doc: PICTURE,
      abilities: { move: false },
    });
    store.setPolicy({ abilities: { editText: false } });
    expect(runCommand(store, [MOVES_AND_EDITS], 'custom:shove')).toMatchObject({
      changed: false,
    });
    expect(runCommand(store, [MOVES], 'custom:shove')).toMatchObject({
      changed: true,
    });
    store.undo();
    store.setPolicy({});
    expect(runCommand(store, [MOVES_AND_EDITS], 'custom:shove')).toMatchObject({
      changed: true,
    });
  });

  it('names the first switch that is off, in the order of the switches', () => {
    const store = createDiagramStore({
      doc: PICTURE,
      abilities: { move: false, editText: false },
    });
    const st = store.getState();
    const ctx = contextFor(st.doc, { policy: st.policy });
    expect(policyRefusal(ctx, shove, undefined, MOVES_AND_EDITS.needs)).toEqual(
      { by: 'ability', ability: 'move' }
    );
  });

  it('steps round the switches with ignorePolicy, as a built-in does', () => {
    const store = createDiagramStore({
      doc: PICTURE,
      abilities: { move: false },
    });
    expect(
      runCommand(store, [MOVES], 'custom:shove', undefined, {
        ignorePolicy: true,
      })
    ).toMatchObject({ changed: true });
  });

  it('runs under every switch when it says nothing, kept only by read-only', () => {
    const store = createDiagramStore({
      doc: PICTURE,
      abilities: {
        move: false,
        resize: false,
        connect: false,
        editText: false,
        delete: false,
      },
    });
    expect(runCommand(store, [SILENT], 'custom:shove')).toMatchObject({
      changed: true,
    });
    store.undo();
    store.setPolicy({ readOnly: true });
    expect(runCommand(store, [SILENT], 'custom:shove')).toMatchObject({
      changed: false,
    });
  });

  it('refuses a list whose command needs something that is not a switch', () => {
    const bad = [{ ...SILENT, needs: ['fly'] }] as unknown as CommandEntry[];
    expect(() => commandRegistry(bad)).toThrow(
      'needs must be a list of move, resize, rotate, connect, editText and delete'
    );
    const loose = [{ ...SILENT, needs: 'move' }] as unknown as CommandEntry[];
    expect(() => commandRegistry(loose)).toThrow('commands[0]: needs must be');
  });
});
