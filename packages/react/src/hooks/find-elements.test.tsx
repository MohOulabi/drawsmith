// @vitest-environment happy-dom

import { patch } from '@drawsmith/core/edit';
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { findElements } from '../editor/elements/find';
import { useFindElements } from './find-elements';
import { doc, withStore } from './test-root';

afterEach(cleanup);

const D = doc({
  nodes: [
    { id: 'a', label: 'Checkout', group: 'inner' },
    { id: 'b', label: 'Pick and pack' },
    { id: 'c', label: 'Ship', group: 'outer', name: 'Dispatch' },
    { id: 'd', label: 'Café crème', group: 'side', hidden: true },
    {
      id: 'user',
      label: 'User',
      stereotype: 'entity',
      compartments: [['+email: string', '+name: string'], ['+login()']],
    },
    { id: 'ar1', label: 'إلغاء الحجز' },
    { id: 'ar2', label: 'مُدِيرُ الطَّلَبَاتِ' },
    { id: 'ar3', label: 'فاتورة رقم ١٢' },
    { id: 'ar4', label: 'مستشفى' },
  ],
  edges: [
    { id: 'e1', from: 'a', to: 'b', label: 'paid', toLabel: '0..*' },
    { id: 'e2', from: 'b', to: 'c' },
  ],
  groups: [
    { id: 'outer', label: 'Fulfilment' },
    { id: 'side', name: 'Kitchen' },
    { id: 'inner', group: 'outer', label: 'Storefront' },
  ],
});

const ids = (query: string) => findElements(D, query).map(m => m.id);

describe('findElements', () => {
  it('finds nothing for an empty query or white space', () => {
    expect(findElements(D, '')).toEqual([]);
    expect(findElements(D, '   \n')).toEqual([]);
  });

  it('finds by label and by name, saying which and where', () => {
    expect(findElements(D, 'pack')).toEqual([
      {
        id: 'b',
        kind: 'node',
        found: [{ field: 'label', text: 'Pick and pack', start: 9, end: 13 }],
      },
    ]);
    const [c] = findElements(D, 'spat');
    expect(c).toEqual({
      id: 'c',
      kind: 'node',
      found: [{ field: 'name', text: 'Dispatch', start: 2, end: 6 }],
    });
    // Both its name and its label hold an "i".
    expect(findElements(D, 'i').find(m => m.id === 'c')?.found).toEqual([
      { field: 'name', text: 'Dispatch', start: 1, end: 2 },
      { field: 'label', text: 'Ship', start: 2, end: 3 },
    ]);
  });

  it('finds a group by its title and by its name, and an edge by its labels', () => {
    expect(findElements(D, 'store')).toEqual([
      {
        id: 'inner',
        kind: 'group',
        found: [{ field: 'title', text: 'Storefront', start: 0, end: 5 }],
      },
    ]);
    expect(ids('kitchen')).toEqual(['side']);
    expect(ids('paid')).toEqual(['e1']);
    expect(findElements(D, '0..*')[0]?.found).toEqual([
      { field: 'label', text: '0..*', start: 0, end: 4 },
    ]);
  });

  it('finds the rows of a class or entity box, and its stereotype', () => {
    expect(findElements(D, 'email')).toEqual([
      {
        id: 'user',
        kind: 'node',
        found: [{ field: 'row', text: '+email: string', start: 1, end: 6 }],
      },
    ]);
    expect(
      findElements(D, 'string')[0]?.found.map(f => [f.field, f.text])
    ).toEqual([
      ['row', '+email: string'],
      ['row', '+name: string'],
    ]);
    expect(ids('entity')).toEqual(['user']);
  });

  it('ignores case and accents, and marks the text as written', () => {
    expect(ids('CHECKOUT')).toEqual(['a']);
    const [d] = findElements(D, 'cafe creme');
    expect(d?.found[0]).toEqual({
      field: 'label',
      text: 'Café crème',
      start: 0,
      end: 10,
    });
    expect(ids('CRÈME')).toEqual(['d']);
  });

  it('reads Arabic as a reader does', () => {
    // Alef with hamza under is alef.
    expect(ids('الغاء')).toEqual(['ar1']);
    expect(ids('إلغاء')).toEqual(['ar1']);
    // Short vowels and shadda are ignored, in the text and the query.
    expect(ids('مدير الطلبات')).toEqual(['ar2']);
    expect(ids('الطَّلَب')).toEqual(['ar2']);
    // Teh marbuta is heh, alef maqsura is yeh, and the digits are digits.
    expect(ids('فاتوره')).toEqual(['ar3']);
    expect(ids('مستشفي')).toEqual(['ar4']);
    expect(ids('12')).toEqual(['ar3']);
    expect(ids('١٢')).toEqual(['ar3']);
    // The mark covers the letters with their vowels.
    const [m] = findElements(D, 'مدير');
    expect(m?.found[0]).toMatchObject({ start: 0, end: 'مُدِيرُ'.length });
  });

  it('finds a parent alone when only the parent matches', () => {
    expect(ids('fulfil')).toEqual(['outer']);
  });

  it('gives matches in the order the element list reads, front first', () => {
    // The tree back to front is outer (inner (a), c), side (d), e1, e2,
    // then the top-level nodes; the list reads it the other way round.
    expect(ids('p')).toEqual(['b', 'e1', 'c']);
    expect(ids('e')).toEqual(['user', 'side', 'd', 'outer', 'inner', 'a']);
  });

  it('does not find an edge by the names of its ends', () => {
    expect(ids('ship')).toEqual(['c']);
  });
});

describe('useFindElements', () => {
  it('finds again when the document changes, and keeps its answer otherwise', () => {
    const { store, wrapper } = withStore(D);
    const { result, rerender } = renderHook(() => useFindElements('ship'), {
      wrapper,
    });
    const first = result.current;
    expect(first.map(m => m.id)).toEqual(['c']);
    act(() => store.select(['a']));
    rerender();
    expect(result.current).toBe(first);
    act(() => {
      store.run(patch, { id: 'b', set: { label: 'Shipping' } });
    });
    expect(result.current.map(m => m.id)).toEqual(['b', 'c']);
  });
});
