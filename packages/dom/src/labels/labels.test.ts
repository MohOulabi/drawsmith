import { defineKind } from '@drawsmith/core';
import { BUILTIN_COMMANDS } from '@drawsmith/core/edit';
import { describe, expect, it } from 'vitest';
import { EDITED_TIMELINE } from '../../../core/src/kinds/test-timeline';
import {
  DEFAULT_LABELS,
  type ElementCounts,
  kindCommandWord,
  type Labels,
  mergeLabels,
  regionWords,
  stepLabel,
  withKinds,
} from './labels';

const none: ElementCounts = { nodes: 0, edges: 0, groups: 0, frames: 0 };

describe('labels', () => {
  it('says the selection in English by default', () => {
    const say = DEFAULT_LABELS.selection;
    expect(say(none)).toBe('Nothing selected');
    expect(say({ ...none, nodes: 1 })).toBe('1 node selected');
    expect(say({ ...none, nodes: 2, edges: 1, groups: 3 })).toBe(
      '2 nodes, 1 edge and 3 groups selected'
    );
    expect(say({ ...none, frames: 1 })).toBe('1 frame selected');
    expect(say({ ...none, groups: 1, frames: 2 })).toBe(
      '1 group and 2 frames selected'
    );
  });

  it('says what the clipboard did', () => {
    const say = DEFAULT_LABELS.clipboard;
    expect(say({ ...none, nodes: 2, operation: 'paste', status: 'ok' })).toBe(
      '2 nodes pasted.'
    );
    expect(
      say({
        ...none,
        operation: 'paste',
        status: 'unsupported',
        detail: 'gantt',
      })
    ).toBe('gantt diagrams cannot be pasted yet.');
  });

  it('names every built-in command', () => {
    expect(Object.keys(DEFAULT_LABELS.commands).sort()).toEqual(
      Object.keys(BUILTIN_COMMANDS).sort()
    );
  });

  it('titles the step of every built-in command', () => {
    expect(Object.keys(DEFAULT_LABELS.steps).sort()).toEqual(
      [...Object.keys(BUILTIN_COMMANDS), 'stream'].sort()
    );
  });

  it('words the step of text that arrives, and what is said of it', () => {
    expect(stepLabel({ command: 'stream' })).toBe('Writing…');
    expect(stepLabel({ command: 'stream', value: 14 })).toBe(
      'Wrote 14 elements'
    );
    expect(stepLabel({ command: 'stream', value: 1 })).toBe('Wrote 1 element');
    const L = DEFAULT_LABELS;
    expect(L.streamStarted).toBe('The diagram is being written.');
    expect(L.streamComplete({ nodes: 9, edges: 5, groups: 0 })).toBe(
      'Diagram complete. 14 elements added: 9 shapes and 5 lines.'
    );
    expect(L.streamComplete({ nodes: 0, edges: 0, groups: 0 })).toBe(
      'Diagram complete. Nothing was added.'
    );
    expect(L.streamStopped({ nodes: 4, edges: 2, groups: 0 })).toBe(
      'Writing stopped. 6 elements added.'
    );
    expect(L.actions.stopStreaming).toBe('Stop writing');
    for (const words of [
      L.streamStarted,
      L.streamComplete({ nodes: 2, edges: 1, groups: 1 }),
      L.streamStopped({ nodes: 1, edges: 0, groups: 0 }),
    ])
      expect(words).not.toMatch(/[;\u2013\u2014]| - /);
  });

  it('turns a step’s name into words', () => {
    const t = (s: Parameters<typeof stepLabel>[0]) => stepLabel(s);
    expect(t({ command: 'moveBy', ids: ['a', 'b', 'c'] })).toBe(
      'Moved 3 elements'
    );
    expect(t({ command: 'moveBy', ids: ['a'], names: ['Cart'] })).toBe(
      'Moved Cart'
    );
    expect(
      t({ command: 'relabel', ids: ['a'], names: ['Paid?'], value: 'Paid?' })
    ).toBe('Renamed Paid?');
    expect(
      t({ command: 'connect', ids: ['a', 'b'], names: ['Cart', 'Checkout'] })
    ).toBe('Connected Cart to Checkout');
    expect(t({ command: 'setDirection', ids: [], value: 'LR' })).toBe(
      'Set the direction to left to right'
    );
    expect(
      t({ command: 'setHidden', ids: ['a'], names: [''], value: true })
    ).toBe('Hid 1 element');
    expect(t({ command: 'addNode', ids: ['a'], names: ['Two\nlines'] })).toBe(
      'Added Two lines'
    );
    expect(
      t({ command: 'reconnect', ids: ['e'], names: ['Pay'], value: 'along' })
    ).toBe('Moved an end of Pay along its side');
    expect(t({ command: 'reconnect', ids: ['e'], names: [''] })).toBe(
      'Reconnected a line'
    );
    expect(
      t({ command: 'moveLifeline', ids: ['a', 'b'], names: ['A', 'B'] })
    ).toBe('Moved 2 elements');
    expect(
      t({ command: 'moveLifeline', ids: ['a'], names: ['A'], value: 'kept' })
    ).toBe('Moved A');
    expect(t({ command: 'moveFragment', ids: ['f'], names: ['loop'] })).toBe(
      'Moved loop'
    );
    expect(t({ command: 'setDestroyedBy', ids: ['c'], names: ['Cache'] })).toBe(
      'Changed where Cache ends'
    );
    expect(t({ command: 'spaceLifelines', ids: ['a', 'b', 'c'] })).toBe(
      'Spaced 3 elements evenly'
    );
    expect(
      t({ command: 'setLabelAt', ids: ['e'], names: ['go'], value: 0.3 })
    ).toBe('Placed the label of go');
    expect(
      t({ command: 'setLabelAt', ids: ['e'], names: [''], value: null })
    ).toBe('Gave the label of a line back');
    expect(
      t({ command: 'resize', ids: ['l'], names: ['API'], value: 120 })
    ).toBe("Resized API's tail");
    expect(t({ command: 'resize', ids: ['l'], names: [''], value: null })).toBe(
      "Resized a lifeline's tail"
    );
    expect(t({})).toBe('Edited');
    expect(t({ label: 'Imported a sketch' })).toBe('Imported a sketch');
    expect(t({ command: 'custom:load-balance', ids: [] })).toBe('Load balance');
    const own = mergeLabels({
      steps: { 'custom:load-balance': w => `Balanced ${w.count}` },
    });
    expect(stepLabel({ command: 'custom:load-balance', ids: ['a'] }, own)).toBe(
      'Balanced 1'
    );
    expect(stepLabel({ command: 'moveBy', ids: ['a', 'b'] }, own)).toBe(
      'Moved 2 elements'
    );
  });

  it('names shapes, a host’s own too', () => {
    expect(DEFAULT_LABELS.shape('rect')).toBe('Rectangle');
    expect(DEFAULT_LABELS.shape('manualInput')).toBe('Manual input');
    expect(DEFAULT_LABELS.shape('custom:load-balancer')).toBe('Load balancer');
  });

  it('takes part of a dictionary over the defaults', () => {
    const l = mergeLabels({ canvas: 'Plan', commands: { group: 'Bundle' } });
    expect(l.canvas).toBe('Plan');
    expect(l.commands.group).toBe('Bundle');
    expect(l.commands.ungroup).toBe('Ungroup');
    expect(l.tools.select).toBe('Select');
  });

  it('lets a language with six plural forms count correctly', () => {
    // Arabic: zero, one, two, few (3 to 10), many (11 to 99), other.
    const rules = new Intl.PluralRules('ar');
    const forms: Record<string, (n: number) => string> = {
      zero: () => 'لا عقد',
      one: () => 'عقدة واحدة',
      two: () => 'عقدتان',
      few: n => `${n} عقد`,
      many: n => `${n} عقدة`,
      other: n => `${n} عقدة`,
    };
    const ar = mergeLabels({
      selection: c => `${forms[rules.select(c.nodes)]?.(c.nodes)} محددة`,
    });
    expect(ar.selection({ ...none, nodes: 2 })).toBe('عقدتان محددة');
    expect(ar.selection({ ...none, nodes: 5 })).toBe('5 عقد محددة');
    expect(ar.selection({ ...none, nodes: 11 })).toBe('11 عقدة محددة');
  });

  it('makes a full dictionary that misses a key fail to compile', () => {
    const { canvas: _left, ...rest } = DEFAULT_LABELS;
    // @ts-expect-error a full dictionary must say `canvas`
    const missing = rest satisfies Labels;
    expect(missing).not.toHaveProperty('canvas');
  });
});

describe('the words of a kind', () => {
  const KINDS = [EDITED_TIMELINE];
  const region = { layout: { name: 'custom:timeline' as const } };

  it('come from the kind, under the host’s', () => {
    const own = withKinds(DEFAULT_LABELS, KINDS);
    expect(own.kinds['custom:timeline']?.label).toBe('Timeline');
    expect(regionWords(region, own)).toBe('Timeline');
    expect(kindCommandWord(own, 'custom:timeline/addAfter')).toBe(
      'Add event after'
    );
    const host = withKinds(
      mergeLabels({
        kinds: {
          'custom:timeline': {
            label: 'الخط الزمني',
            words: { addAfter: 'أضف حدثًا بعده' },
          },
        },
      }),
      KINDS
    );
    expect(regionWords(region, host)).toBe('الخط الزمني');
    expect(kindCommandWord(host, 'custom:timeline/addAfter')).toBe(
      'أضف حدثًا بعده'
    );
    // A word the host leaves out is the kind's own.
    expect(kindCommandWord(host, 'custom:timeline/setMilestone')).toBe(
      'Make milestone'
    );
    expect(stepLabel({ command: 'custom:timeline/addAfter' }, host)).toBe(
      'أضف حدثًا بعده'
    );
  });

  it('name a host shape a kind offers by the kind’s word for its node', () => {
    const steps = defineKind({
      name: 'custom:steps',
      words: { check: 'Check' },
      nodes: {
        check: { shape: 'custom:steps/check' },
        plain: { shape: 'round' },
      },
    });
    const own = withKinds(DEFAULT_LABELS, [steps]);
    expect(own.shape('custom:steps/check')).toBe('Check');
    // A built-in shape keeps its own name, and a shape no kind offers too.
    expect(own.shape('round')).toBe(DEFAULT_LABELS.shape('round'));
    expect(own.shape('custom:other')).toBe(
      DEFAULT_LABELS.shape('custom:other')
    );
    const host = withKinds(
      mergeLabels({
        kinds: { 'custom:steps': { words: { check: 'فحص' } } },
      }),
      [steps]
    );
    expect(host.shape('custom:steps/check')).toBe('فحص');
  });

  it('name the command of a kind that takes the mind map’s name', () => {
    const labels = mergeLabels({
      kinds: { mindmap: { label: 'Mind map', words: { mark: 'Mark' } } },
    });
    expect(kindCommandWord(labels, 'mindmap/mark')).toBe('Mark');
  });

  it('are the same dictionary for the same arguments', () => {
    expect(withKinds(DEFAULT_LABELS, KINDS)).toBe(
      withKinds(DEFAULT_LABELS, KINDS)
    );
    expect(withKinds(DEFAULT_LABELS, [])).toBe(DEFAULT_LABELS);
  });

  it('are merged word by word by mergeLabels', () => {
    const first = mergeLabels({
      kinds: { 'custom:a': { label: 'A', words: { x: '1', y: '2' } } },
    });
    const next = mergeLabels(
      { kinds: { 'custom:a': { words: { y: '3' } } } },
      first
    );
    expect(next.kinds['custom:a']).toEqual({
      label: 'A',
      words: { x: '1', y: '3' },
    });
  });

  it('leave a region of an unknown kind called a layout', () => {
    expect(regionWords(region)).toBe(DEFAULT_LABELS.layoutRegion);
  });
});
