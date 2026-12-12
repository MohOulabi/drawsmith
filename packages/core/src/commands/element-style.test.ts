import { describe, expect, it } from 'vitest';

import { elementStyle, styleSelection } from './style';
import { doc, pure, undoable } from './test-commands';

const DOC = doc({
  nodes: [
    {
      id: 'a',
      shape: 'diamond',
      icon: 'server',
      style: { fill: 'sky', color: 'indigo', fontSize: 18, radius: 4 },
    },
    { id: 'b', style: { textColor: 'rose', strokeWidth: 3 } },
    { id: 'c', shape: 'round' },
  ],
  edges: [
    {
      id: 'ab',
      from: 'a',
      to: 'b',
      dash: true,
      toHead: 'circle',
      routing: 'curved',
      style: { color: 'amber' },
    },
    { id: 'bc', from: 'b', to: 'c', fromHead: 'open' },
  ],
});

describe('elementStyle', () => {
  it('reads every field of the kind, null where the theme decides', () => {
    expect(elementStyle(DOC, 'a')).toEqual({
      color: 'indigo',
      textColor: null,
      strokeWidth: null,
      opacity: null,
      font: null,
      fontSize: 18,
      fontWeight: null,
      italic: null,
      underline: null,
      strikethrough: null,
      fill: 'sky',
      gradient: null,
      gradientDirection: null,
      radius: 4,
      shadow: null,
      padding: null,
      dash: null,
      dashStyle: null,
    });
    expect(elementStyle(DOC, 'ab')).toMatchObject({
      color: 'amber',
      routing: 'curved',
      fromHead: null,
      toHead: 'circle',
      dash: true,
      dashStyle: null,
    });
    expect(elementStyle(DOC, 'nothing')).toBeNull();
  });

  it('gives others the same look, each taking the fields its kind takes', () => {
    const style = elementStyle(DOC, 'a');
    if (!style) throw new Error('no style');
    const r = pure(DOC, styleSelection, { style, ids: ['b', 'c', 'bc'] });
    const b = r.doc.nodes.find(n => n.id === 'b');
    expect(b?.style).toEqual({
      color: 'indigo',
      fontSize: 18,
      fill: 'sky',
      radius: 4,
    });
    // Shape and icon say what a node is, so they stay.
    expect(r.doc.nodes.find(n => n.id === 'c')?.shape).toBe('round');
    // An edge takes no fill, radius or padding, and keeps its heads.
    const bc = r.doc.edges.find(e => e.id === 'bc');
    expect(bc?.style).toEqual({ color: 'indigo', fontSize: 18 });
    expect(bc?.fromHead).toBe('open');
    undoable(DOC, styleSelection, { style }, ['b', 'bc']);

    const line = elementStyle(DOC, 'ab');
    if (!line) throw new Error('no style');
    const lr = pure(DOC, styleSelection, { style: line, ids: ['bc'] });
    expect(lr.doc.edges.find(e => e.id === 'bc')).toEqual({
      id: 'bc',
      from: 'b',
      to: 'c',
      dash: true,
      toHead: 'circle',
      routing: 'curved',
      style: { color: 'amber' },
    });
  });
});
