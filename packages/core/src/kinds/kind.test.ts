/* The kind object: what `defineKind` makes, how one kind starts from
   another, and what the checker says of a kind that cannot be used. */

import { describe, expect, expectTypeOf, it } from 'vitest';

import type { CanConnectQuestion } from '../commands/policy';
import type { DiagramDoc, DiagramNode } from '../model/types';
import { registriesOf } from '../parts/resolve';
import type { KindLookContext } from '../svg/measure/kind-look';
import { combinePacks } from '../svg/packs';
import type { KindCommandContext, KindTypes } from './commands';
import { defineKind, type Kind, type KindUnit } from './kind';
import { mindMap } from './own/mind-map';
import { kindListProblems, kindProblems } from './problems';
import { TIMELINE } from './test-timeline';

describe('defineKind', () => {
  it('gives the kind as written, frozen', () => {
    const kind = defineKind({ name: 'custom:board', layout: 'tree' });
    expect(kind).toEqual({ name: 'custom:board', layout: 'tree' });
    expect(Object.isFrozen(kind)).toBe(true);
    expect(kindProblems(kind)).toEqual([]);
  });

  it('leaves out an editing that says nothing', () => {
    const kind = defineKind({ name: 'custom:board', editing: {} });
    expect(kind).toEqual({ name: 'custom:board' });
  });
});

describe('a kind typed by KindTypes', () => {
  it('types its look, canConnect and commands with no cast', () => {
    const typed = defineKind<KindTypes>({
      name: 'custom:typed',
      look(node, ctx) {
        expectTypeOf(node).toEqualTypeOf<DiagramNode>();
        expectTypeOf(ctx).toEqualTypeOf<KindLookContext>();
        return {
          style: { color: ctx.theme.node.fontSize > 0 ? 'teal' : 'rose' },
        };
      },
      canConnect(question) {
        expectTypeOf(question).toEqualTypeOf<CanConnectQuestion>();
        return question.from !== question.to;
      },
      commands: {
        mark: {
          run(ctx, args: { readonly value: boolean }) {
            expectTypeOf(ctx).toEqualTypeOf<KindCommandContext>();
            expectTypeOf(ctx.unit).toEqualTypeOf<KindUnit>();
            return { ops: args.value ? [] : [] };
          },
        },
      },
    });
    // Every list of kinds takes it.
    const list: readonly Kind[] = [typed, mindMap];
    expect(list).toHaveLength(2);
    expect(kindProblems(typed)).toEqual([]);
  });

  it('types a kind started from the mind map, whose look can be asked', () => {
    const mine = defineKind<KindTypes>({
      extends: mindMap,
      name: 'custom:review',
      look(node, ctx) {
        expectTypeOf(ctx).toEqualTypeOf<KindLookContext>();
        const own = mindMap.look?.(node, ctx);
        return node.meta?.decided ? { ...own, style: { color: 'teal' } } : own;
      },
      commands: {
        open: { run: ctx => ({ ops: [], select: ctx.unit.selection }) },
      },
    });
    expectTypeOf(mine).toEqualTypeOf<Kind<KindTypes>>();
    expect(kindProblems(mine)).toEqual([]);
  });
});

describe('a kind made with no type argument', () => {
  it('types its look, canConnect and commands as KindTypes does', () => {
    const plain = defineKind({
      name: 'custom:plain',
      look(node, ctx) {
        expectTypeOf(ctx).toEqualTypeOf<KindLookContext>();
        return node.label ? { style: { color: 'teal' } } : undefined;
      },
      canConnect(question) {
        expectTypeOf(question).toEqualTypeOf<CanConnectQuestion>();
        return question.from.id !== question.to.id;
      },
      commands: {
        open: {
          run(ctx, args: { readonly id: string }) {
            expectTypeOf(ctx).toEqualTypeOf<KindCommandContext>();
            return { ops: [], select: [args.id, ...ctx.unit.selection] };
          },
        },
      },
    });
    expectTypeOf(plain).toEqualTypeOf<Kind<KindTypes>>();
    const list: readonly Kind[] = [plain, mindMap];
    expect(list).toHaveLength(2);
    expect(kindProblems(plain)).toEqual([]);
  });
});

describe('a kind that starts from another', () => {
  it('keeps every field it does not give', () => {
    const mine = defineKind({ extends: TIMELINE, name: 'custom:roadmap' });
    expect(mine.name).toBe('custom:roadmap');
    expect(mine.layout).toBe(TIMELINE.layout);
    expect(mine.editing).toEqual({ byPosition: false, bends: false });
    expect('extends' in mine).toBe(false);
    expect(kindProblems(mine)).toEqual([]);
  });

  it('replaces a field that holds no names', () => {
    const mine = defineKind({
      extends: TIMELINE,
      name: 'custom:roadmap',
      layout: 'layered',
    });
    expect(mine.layout).toBe('layered');
    expect(mine.editing).toEqual(TIMELINE.editing);
  });

  it('merges editing name by name, and null removes a name', () => {
    const mine = defineKind({
      extends: TIMELINE,
      name: 'custom:roadmap',
      editing: { bends: null, ends: false },
    });
    expect(mine.editing).toEqual({ byPosition: false, ends: false });
    // The kind it started from is as it was.
    expect(TIMELINE.editing).toEqual({ byPosition: false, bends: false });
  });

  it('has no editing left when every name is removed', () => {
    const mine = defineKind({
      extends: TIMELINE,
      name: 'custom:roadmap',
      editing: { byPosition: null, bends: null },
    });
    expect('editing' in mine).toBe(false);
  });

  it('starts from a kind that itself started from one', () => {
    const second = defineKind({
      extends: TIMELINE,
      name: 'custom:second',
      editing: { ends: false },
    });
    const third = defineKind({
      extends: second,
      name: 'custom:third',
      editing: { bends: true },
    });
    expect(third.editing).toEqual({
      byPosition: false,
      bends: true,
      ends: false,
    });
    expect(third.layout).toBe(TIMELINE.layout);
  });
});

describe('kindProblems', () => {
  const problems = (kind: unknown) => kindProblems(kind as Kind);

  it('says nothing of a kind that can be used', () => {
    expect(kindProblems(TIMELINE)).toEqual([]);
    expect(problems({ name: 'custom:plain' })).toEqual([]);
  });

  it('names every problem, and never throws', () => {
    expect(problems(null)).toEqual(['it is not an object']);
    expect(problems('custom:timeline')).toEqual(['it is not an object']);
    expect(problems({ name: 'flowchart' })).toEqual([
      expect.stringContaining('is not custom:<name>'),
    ]);
    // The library's own kinds may be given under their own names.
    expect(problems({ name: 'sequence' })).toEqual([]);
    expect(problems({ name: 'mindmap' })).toEqual([]);
    expect(
      problems({
        name: 'custom:x',
        layout: 'grid',
        editing: { bends: 'no' },
      })
    ).toEqual([
      expect.stringContaining('layout "grid" is not a built-in layout'),
      'editing.bends must be true or false',
    ]);
    expect(problems({ name: 'custom:x', layout: {} })).toEqual([
      'layout.run must be a function',
    ]);
    expect(problems({ name: 'custom:x', layout: 4, editing: 4 })).toEqual([
      'layout must be a built-in layout name or an object with run',
      'editing must be an object',
    ]);
  });

  it('refuses what its things need given as anything but a function', () => {
    expect(
      problems({ name: 'custom:x', editing: { needs: ['launch'] } })
    ).toEqual([
      'editing.needs must be a function from a unit and an element to the ids it needs',
    ]);
    expect(
      problems({ name: 'custom:x', editing: { needs: () => [] } })
    ).toEqual([]);
  });

  it('refuses a layout that says how it is edited', () => {
    const engine = {
      name: 'custom:row',
      editing: { byPosition: false },
      run: async (doc: DiagramDoc) => ({ doc }),
    };
    expect(problems({ name: 'custom:x', layout: engine })).toEqual([
      expect.stringContaining('layout.editing is not read in a kind'),
    ]);
  });

  it('refuses a kind written with extends and not made with defineKind', () => {
    expect(problems({ name: 'custom:x', extends: TIMELINE })).toEqual([
      expect.stringContaining('extends is read by defineKind'),
    ]);
  });
});

describe('a list of kinds', () => {
  it('names each problem by its place, and a name used twice', () => {
    const list = [TIMELINE, { name: 'custom:x', layout: {} }, TIMELINE];
    expect(kindListProblems(list)).toEqual([
      'kinds[1]: layout.run must be a function',
      'kinds[2]: custom:timeline appears twice',
    ]);
    expect(kindListProblems('kinds')).toEqual(['kinds must be an array']);
    expect(kindListProblems(undefined)).toEqual([]);
    expect(kindListProblems([TIMELINE])).toEqual([]);
  });

  it('fails with the other lists when it cannot be used', () => {
    expect(() =>
      registriesOf({ kinds: [{ name: 'timeline' } as Kind] })
    ).toThrow(/kinds\[0\]: the name "timeline" is not custom:<name>/);
    expect(() => registriesOf({ kinds: [TIMELINE] })).not.toThrow();
  });

  it('is joined by combinePacks, which refuses a name twice', () => {
    const other = defineKind({ name: 'custom:board' });
    expect(
      combinePacks([{ kinds: [TIMELINE] }, { kinds: [other] }]).kinds
    ).toEqual([TIMELINE, other]);
    expect(() =>
      combinePacks([{ kinds: [TIMELINE] }, { kinds: [TIMELINE] }])
    ).toThrow(/kinds\[1\]: custom:timeline appears twice/);
  });
});
