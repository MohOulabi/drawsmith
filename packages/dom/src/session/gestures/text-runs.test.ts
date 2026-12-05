// @vitest-environment happy-dom
import type { DiagramDoc } from '@drawsmith/core';
import { describe, expect, it } from 'vitest';
import { setUpSessions } from '../test-session';

const s = setUpSessions();

function key(k: string, mod: boolean, shift = false) {
  return {
    type: 'key' as const,
    key: k,
    shift,
    alt: false,
    mod,
    composing: false,
  };
}

describe('the text field and a label in several looks', () => {
  const doc: DiagramDoc = {
    version: 1,
    kind: 'flowchart',
    nodes: [
      {
        id: 'a',
        label: 'Orders API',
        labelRuns: [{ text: 'Orders', italic: true }, { text: ' API' }],
        x: 0,
        y: 0,
      },
    ],
    edges: [],
  };

  it('hands out the runs, keeps their looks as text is typed and takes the chords over the selection', async () => {
    const { store, editor } = await s.open(doc);
    store.select(['a']);
    s.key('Enter');
    expect(editor.getOverlay()?.field?.runs).toEqual(doc.nodes[0]?.labelRuns);
    editor.field({ type: 'input', value: 'Orders API v2' });
    editor.field({ type: 'select', from: 7, to: 10 });
    expect(editor.field(key('b', true))).toBe('handled');
    editor.field({ type: 'select', from: 0, to: 6 });
    // every character there is italic, so the chord takes it away
    editor.field(key('i', true));
    editor.field({ type: 'select', from: 11, to: 13 });
    editor.field(key('x', true, true));
    editor.field(key('Enter', false));
    expect(store.getState().doc.nodes[0]).toMatchObject({
      label: 'Orders API v2',
      labelRuns: [
        { text: 'Orders ' },
        { text: 'API', fontWeight: 700 },
        { text: ' ' },
        { text: 'v2', strikethrough: true },
      ],
    });
  });

  it('saves a change of looks alone, with the same text', async () => {
    const { store, editor } = await s.open(doc);
    store.select(['a']);
    s.key('Enter');
    editor.field({ type: 'select', from: 0, to: 10 });
    editor.field(key('\\', true));
    editor.field(key('Enter', false));
    expect(store.getState().doc.nodes[0]?.labelRuns).toBeUndefined();
    expect(store.getState().doc.nodes[0]?.label).toBe('Orders API');
  });

  it('hands out the looks as CSS, the selection and the look over it', async () => {
    const { store, editor } = await s.open({
      ...doc,
      nodes: [
        {
          id: 'a',
          label: 'Orders API',
          labelRuns: [
            { text: 'Orders', textColor: 'rose', font: 'mono' },
            { text: ' API', fontScale: 2 },
          ],
          x: 0,
          y: 0,
        },
      ],
    });
    store.select(['a']);
    s.key('Enter');
    const field = editor.getOverlay()?.field;
    expect(field?.value).toBe('Orders API');
    expect(field?.revision).toBe(0);
    expect(field?.looks).toEqual([
      {
        text: 'Orders',
        color: 'var(--drawsmith-rose)',
        fontFamily: 'var(--drawsmith-font-mono)',
      },
      { text: ' API', fontSize: (field?.fontSize ?? 0) * 2 },
    ]);
    editor.field({ type: 'select', from: 0, to: 3 });
    expect(editor.getOverlay()?.field?.selection).toEqual({ from: 0, to: 3 });
    expect(editor.getOverlay()?.field?.over.style.textColor).toBe('rose');
  });

  it('takes looks from a bar, links through the one guard, and asks for a link on Mod+K', async () => {
    const { store, editor } = await s.open(doc);
    store.select(['a']);
    s.key('Enter');
    editor.field({ type: 'select', from: 7, to: 10 });
    expect(editor.field(key('k', true))).toBe('link');
    expect(
      editor.field({ type: 'style', style: { link: 'javascript:alert(1)' } })
    ).toBe('pass');
    expect(
      editor.field({ type: 'style', style: { link: ' https://example.com ' } })
    ).toBe('handled');
    expect(editor.getOverlay()?.field?.revision).toBe(1);
    editor.field({ type: 'style', style: { textColor: 'teal' } });
    editor.field({ type: 'select', from: 0, to: 0 });
    // nothing selected: nothing to link
    expect(editor.field(key('k', true))).toBe('handled');
    editor.field({ type: 'select', from: 7, to: 10 });
    editor.field({ type: 'unstyle', keys: ['link'] });
    editor.field(key('Enter', false));
    expect(store.getState().doc.nodes[0]?.labelRuns).toEqual([
      { text: 'Orders', italic: true },
      { text: ' ' },
      { text: 'API', textColor: 'teal' },
    ]);
  });

  it('takes the looks a field shows with what was typed', async () => {
    const { store, editor } = await s.open(doc);
    store.select(['a']);
    s.key('Enter');
    editor.field({
      type: 'input',
      value: 'Orders APIs',
      runs: [
        { text: 'Orders', italic: true },
        { text: ' APIs', underline: true },
      ],
    });
    // what was typed is not the session's own change
    expect(editor.getOverlay()?.field?.revision).toBe(0);
    editor.field({ type: 'input', value: 'Plain', runs: null });
    expect(editor.getOverlay()?.field?.looks).toBeNull();
    editor.field(key('Enter', false));
    expect(store.getState().doc.nodes[0]?.labelRuns).toBeUndefined();
  });

  it('places pasted HTML with its looks, and leaves plain text to the field', async () => {
    const { store, editor } = await s.open(doc);
    store.select(['a']);
    s.key('Enter');
    editor.field({ type: 'select', from: 7, to: 10 });
    expect(editor.field({ type: 'paste', text: 'v2' })).toBe('pass');
    expect(
      editor.field({ type: 'paste', text: 'v2', html: '<span>v2</span>' })
    ).toBe('pass');
    expect(
      editor.field({
        type: 'paste',
        text: 'v2 beta',
        html: '<meta charset="utf-8"><b>v2</b> <i>beta</i>',
      })
    ).toBe('handled');
    const field = editor.getOverlay()?.field;
    expect(field?.value).toBe('Orders v2 beta');
    expect(field?.selection).toEqual({ from: 14, to: 14 });
    editor.field(key('Enter', false));
    expect(store.getState().doc.nodes[0]?.labelRuns).toEqual([
      { text: 'Orders', italic: true },
      { text: ' ' },
      { text: 'v2', fontWeight: 700 },
      { text: ' ' },
      { text: 'beta', italic: true },
    ]);
  });

  it('undoes and redoes its own steps once it has changed the looks', async () => {
    const { store, editor } = await s.open(doc);
    store.select(['a']);
    s.key('Enter');
    // before any change of its own, undo is the field's
    expect(editor.field(key('z', true))).toBe('pass');
    editor.field({ type: 'select', from: 0, to: 6 });
    editor.field(key('b', true));
    editor.field(key('u', true));
    expect(editor.field(key('z', true))).toBe('handled');
    expect(editor.getOverlay()?.field?.runs).toEqual([
      { text: 'Orders', italic: true, fontWeight: 700 },
      { text: ' API' },
    ]);
    editor.field(key('z', true));
    expect(editor.getOverlay()?.field?.runs).toEqual(doc.nodes[0]?.labelRuns);
    editor.field(key('y', true));
    editor.field(key('z', true, true));
    expect(editor.getOverlay()?.field?.runs?.[0]).toMatchObject({
      underline: true,
      fontWeight: 700,
    });
    const revision = editor.getOverlay()?.field?.revision ?? 0;
    expect(revision).toBe(6);
    editor.field(key('Enter', false));
    expect(store.getState().doc.nodes[0]?.labelRuns?.[0]).toMatchObject({
      underline: true,
    });
  });
});
