import { describe, expect, expectTypeOf, it } from 'vitest';

import type { CoerceNote } from './coerce';
import { COERCE_CODES, coerceDoc } from './coerce';
import { coerceSeverity } from './coerce/notes';
import type { DrawioWarning } from './drawio';
import type { DrawioWriteWarning } from './drawio/write';
import { toDrawio } from './drawio/write';
import type { JsonWarning } from './json';
import { fromJson } from './json';
import type { KindTextRead } from './kinds';
import { defineKind, readKindText } from './kinds';
import type { LayoutNote } from './layout';
import { LAYOUT_CODES } from './layout';
import { layoutNote } from './layout/notes';
import type { MermaidWarning } from './mermaid';
import type { MermaidWriteWarning } from './mermaid/write';
import { toMermaid } from './mermaid/write';
import type { PlantUMLWarning } from './plantuml';
import type { RenderWarning } from './render';
import type { MeasureNote } from './svg';

/* Every warning and note a reader, a writer, layout or a drawing returns
   has the same base: a code, a severity and a message, so a host can sort
   and filter them alike without asking which step said each. */

interface Base {
  code: string;
  severity: 'warning' | 'info';
  message: string;
}

describe('warnings share one base shape', () => {
  it('in their types', () => {
    expectTypeOf<CoerceNote>().toMatchTypeOf<Base>();
    expectTypeOf<JsonWarning>().toMatchTypeOf<Base>();
    expectTypeOf<MermaidWarning>().toMatchTypeOf<Base>();
    expectTypeOf<MermaidWriteWarning>().toMatchTypeOf<Base>();
    expectTypeOf<DrawioWarning>().toMatchTypeOf<Base>();
    expectTypeOf<DrawioWriteWarning>().toMatchTypeOf<Base>();
    expectTypeOf<PlantUMLWarning>().toMatchTypeOf<Base>();
    expectTypeOf<LayoutNote>().toMatchTypeOf<Base>();
    expectTypeOf<MeasureNote>().toMatchTypeOf<Base>();
    expectTypeOf<RenderWarning>().toMatchTypeOf<Base>();
    expectTypeOf<KindTextRead['warnings'][number]>().toMatchTypeOf<Base>();
  });

  it('and each code has one severity', () => {
    for (const code of COERCE_CODES)
      expect(['warning', 'info']).toContain(coerceSeverity(code));
    for (const code of LAYOUT_CODES)
      expect(['warning', 'info']).toContain(layoutNote(code, '').severity);
  });

  it('as the readers and writers give them', async () => {
    const has = (list: readonly object[]) => {
      expect(list.length).toBeGreaterThan(0);
      for (const w of list)
        expect(Object.keys(w)).toEqual(
          expect.arrayContaining(['code', 'severity', 'message'])
        );
    };
    has(fromJson('{"nodes": [{"id": "a", "shape": 7}], "edges": [').warnings);
    has(coerceDoc({ nodes: [{ id: 'a', x: 1 }] }).notes);
    const doc = coerceDoc({
      version: 1,
      nodes: [
        { id: 'a b', x: 10, y: 10, meta: { k: 1 } },
        { id: 'b', shape: 'custom:mine' },
      ],
      edges: [{ id: 'e', from: 'a b', to: 'b' }],
    }).doc;
    has(toMermaid(doc).warnings);
    has((await toDrawio(doc)).warnings);
    const kind = defineKind({
      name: 'custom:lines',
      read: text =>
        text.startsWith('lines')
          ? {
              doc: { version: 1, nodes: [{ id: 'a' }], edges: [] },
              warnings: [{ code: 'custom:odd', message: 'Odd.' }],
            }
          : null,
    });
    const read = readKindText('lines', [kind]);
    has(read?.warnings ?? []);
    expect(read?.warnings[0]?.severity).toBe('warning');
  });
});
