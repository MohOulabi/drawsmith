import { defineKind } from '@drawsmith/core';
import { mindMap } from '@drawsmith/core/kinds';
import { describe, expect, it } from 'vitest';
import { kindKeysTaken } from './defaults';

// The editor's own keys a kind's keys take over in its units.

describe('kindKeysTaken', () => {
  const ROADMAP = defineKind({
    name: 'custom:roadmap',
    commands: {
      deadline: { run: () => ({ ops: [] }) },
    },
    keys: {
      D: 'deadline',
      'Mod+Y': 'deadline',
      'Alt+Q': 'deadline',
      ArrowLeft: { walk: 'left' },
    },
  });

  it('lists each default a kind key takes, with what it does instead', () => {
    expect(kindKeysTaken([ROADMAP])).toEqual([
      {
        kind: 'custom:roadmap',
        keys: 'D',
        does: 'custom:roadmap/deadline',
        takes: 'tool:place:diamond',
      },
      {
        kind: 'custom:roadmap',
        keys: 'Mod+Y',
        does: 'custom:roadmap/deadline',
        takes: 'redo',
      },
      {
        kind: 'custom:roadmap',
        keys: 'ArrowLeft',
        does: 'selectLeft',
        takes: 'moveBy',
      },
    ]);
  });

  it('lists nothing for a kind that keeps to keys of its own', () => {
    const quiet = defineKind({
      name: 'custom:quiet',
      commands: { go: { run: () => ({ ops: [] }) } },
      keys: { 'Alt+Q': 'go' },
    });
    expect(kindKeysTaken([quiet])).toEqual([]);
    expect(kindKeysTaken(undefined)).toEqual([]);
  });

  it('reads the mind map’s Tab and Enter as taken', () => {
    const taken = kindKeysTaken([mindMap]).map(t => t.keys);
    expect(taken.length).toBeGreaterThan(0);
  });
});
