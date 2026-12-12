import { describe, expect, it } from 'vitest';

import type { DiagramDoc } from '../../model/types';
import { fromMermaid } from '../from-mermaid';
import { expectValidDoc } from '../test-helpers';
import { MERMAID_WRITE_TYPES, toMermaid } from './to-mermaid';

const read = (text: string): DiagramDoc => expectValidDoc(fromMermaid(text));

describe('what a write leaves out', () => {
  it('is nothing for a flowchart written as one', () => {
    const out = toMermaid(read('flowchart LR\n  a[A] --> b[B]'));
    expect(out.leftOut).toEqual({ elements: [], fields: [] });
  });

  it('names each kind of field once, by what was left out', () => {
    const doc = read('flowchart LR\n  a[A] --> b[B]');
    const placed: DiagramDoc = {
      ...doc,
      meta: { host: 1 },
      nodes: doc.nodes.map((n, i) => ({ ...n, x: i * 100, y: 0 })),
    };
    const out = toMermaid(placed);
    expect(out.leftOut.elements).toEqual([]);
    expect(out.leftOut.fields).toContain('Host data (meta)');
    expect(new Set(out.leftOut.fields).size).toBe(out.leftOut.fields.length);
    // Every field counted is one a `dropped` warning names.
    const dropped = out.warnings.filter(w => w.code === 'dropped');
    expect(dropped.length).toBe(out.leftOut.fields.length);
  });

  it('names the elements a type has no place for', () => {
    const doc = read('flowchart LR\n  a[A] --> b[B]\n  b --> c[C]');
    const out = toMermaid(doc, { type: 'sequence' });
    expect(out.leftOut.elements.length).toBeGreaterThan(0);
    for (const id of out.leftOut.elements)
      expect(out.warnings.some(w => w.code === 'skipped' && w.id === id)).toBe(
        true
      );
  });

  it('does not count a field that only says how a board is shown', () => {
    const board = read(
      'kanban\n  todo[To do]\n    a[A]\n  done[Done]\n    b[B]'
    );
    const out = toMermaid({ ...board, direction: 'RL' });
    expect(out.type).toBe('kanban');
    expect(out.warnings.map(w => w.code)).toContain('dropped');
    expect(out.leftOut).toEqual({ elements: [], fields: [] });
  });

  it('counts what lies outside a region written alone', () => {
    const map = read('mindmap\n  root((Root))\n    a\n    b');
    const doc: DiagramDoc = {
      version: 1,
      notation: { name: 'mermaid', type: 'mindmap' },
      groups: [{ id: 'region:1', layout: { name: 'radial' }, frame: false }],
      nodes: [
        ...map.nodes.map(n => ({ ...n, group: 'region:1' })),
        { id: 'stray', label: 'Stray' },
      ],
      edges: map.edges,
    };
    const out = toMermaid(doc);
    expect(out.type).toBe('mindmap');
    expect(out.leftOut.elements).toContain('stray');
  });

  it('is given for every type', () => {
    const doc = read('flowchart LR\n  a[A] --> b[B]');
    for (const type of MERMAID_WRITE_TYPES) {
      const { leftOut } = toMermaid(doc, { type });
      expect(Array.isArray(leftOut.elements)).toBe(true);
      expect(Array.isArray(leftOut.fields)).toBe(true);
    }
  });
});
