import { BUILTIN_COMMANDS } from '@drawsmith/core/edit';
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_LABELS,
  type ElementCounts,
  type Labels,
  mergeLabels,
} from './labels';

const none: ElementCounts = { nodes: 0, edges: 0, groups: 0 };

describe('labels', () => {
  it('says the selection in English by default', () => {
    const say = DEFAULT_LABELS.selection;
    expect(say(none)).toBe('Nothing selected');
    expect(say({ ...none, nodes: 1 })).toBe('1 node selected');
    expect(say({ nodes: 2, edges: 1, groups: 3 })).toBe(
      '2 nodes, 1 edge and 3 groups selected'
    );
  });

  it('says what the clipboard did', () => {
    const say = DEFAULT_LABELS.clipboard;
    expect(say({ ...none, nodes: 2, operation: 'paste', status: 'done' })).toBe(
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
