// @vitest-environment happy-dom
/* Plugins written as a host writes them behave the same on a Canvas alone
   and on a Canvas inside an EditorRoot, in strict mode: attached once,
   told when the document is replaced and when read-only is switched,
   changed in place, and leaving nothing behind once the editor goes. */

import type { DiagramDoc } from '@drawsmith/core';
import {
  type CanChange,
  type CanConnect,
  connect,
  createDiagramStore,
  type DiagramStore,
  deleteElements,
  relabel,
} from '@drawsmith/core/edit';
import type { EditorExtension } from '@drawsmith/dom/edit';
import { act, cleanup, render, waitFor } from '@testing-library/react';
import { type ReactElement, StrictMode } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { makeRoom } from '../edit';
import { EditorRoot } from '../parts';
import { Canvas } from './canvas';

afterEach(cleanup);

const DOC: DiagramDoc = {
  version: 1,
  nodes: [
    { id: 'a', label: 'A', x: 0, y: 0 },
    { id: 'b', label: 'B', x: 0, y: 120 },
  ],
  edges: [],
};

let heard: string[] = [];

/** Follows the session's life. */
const life: EditorExtension = (element, store) => {
  heard.push('attach');
  element.dataset.life = 'on';
  let readOnly = store.getState().policy.readOnly === true;
  const offChange = store.onChange(e => {
    if (e.source === 'load') heard.push('replaced');
  });
  const offState = store.subscribe(() => {
    const now = store.getState().policy.readOnly === true;
    if (now === readOnly) return;
    readOnly = now;
    heard.push(now ? 'read-only' : 'editable');
  });
  return () => {
    offState();
    offChange();
    delete element.dataset.life;
    heard.push('off');
  };
};

/** A button kept beside the drawing, over the first node. */
const button: EditorExtension = (element, _store, ctx) => {
  const b = document.createElement('button');
  b.dataset.plugin = 'button';
  element.parentElement?.append(b);
  const place = () => {
    const box = ctx.geometry()?.nodes[0];
    if (box) b.style.left = `${ctx.toClient(box.x, box.y).x}px`;
  };
  ctx.onShown(place);
  ctx.onView(place);
  return () => b.remove();
};

const PLUGINS = [life, button, makeRoom];

type Make = (props: {
  doc: DiagramDoc;
  readOnly: boolean;
  extensions: readonly EditorExtension[];
}) => ReactElement;

const ALONE: Make = ({ doc, readOnly, extensions }) => (
  <EditorRoot doc={doc} readOnly={readOnly}>
    <Canvas extensions={extensions} />
  </EditorRoot>
);
const FROM_ROOT: Make = ({ doc, readOnly, extensions }) => (
  <EditorRoot doc={doc} readOnly={readOnly} extensions={extensions}>
    <Canvas />
  </EditorRoot>
);

describe('plugins in React', () => {
  for (const [name, make] of [
    ['on the canvas', ALONE],
    ['from the root', FROM_ROOT],
  ] as const) {
    it(`behave as on a session of their own, ${name}`, async () => {
      heard = [];
      const show = (p: Parameters<Make>[0]) => (
        <StrictMode>{make(p)}</StrictMode>
      );
      let props = { doc: DOC, readOnly: false, extensions: PLUGINS };
      const view = render(show(props));
      const buttons = () =>
        view.container.querySelectorAll('[data-plugin="button"]');
      await waitFor(() => expect(buttons()).toHaveLength(1));
      // Strict mode starts the session twice; one is left attached.
      expect(heard.filter(h => h === 'attach').length).toBe(
        heard.filter(h => h === 'off').length + 1
      );
      heard = [];
      props = { ...props, readOnly: true };
      view.rerender(show(props));
      props = { ...props, readOnly: false };
      view.rerender(show(props));
      props = {
        ...props,
        doc: { ...DOC, nodes: [...DOC.nodes, { id: 'c', label: 'C' }] },
      };
      view.rerender(show(props));
      // A new list of the same plugins changes nothing; taking them off
      // and adding them back attaches them once more.
      props = { ...props, extensions: [...PLUGINS].reverse() };
      view.rerender(show(props));
      props = { ...props, extensions: [] };
      view.rerender(show(props));
      expect(buttons()).toHaveLength(0);
      props = { ...props, extensions: PLUGINS };
      view.rerender(show(props));
      expect(buttons()).toHaveLength(1);
      expect(heard).toEqual([
        'read-only',
        'editable',
        'replaced',
        'off',
        'attach',
      ]);
      const svg = view.container.querySelector('svg');
      act(() => view.unmount());
      expect(heard.at(-1)).toBe('off');
      expect(svg?.dataset.life).toBeUndefined();
      expect(document.querySelectorAll('[data-plugin]')).toHaveLength(0);
    });
  }
});

/** What the plugin and the host were asked, in order. */
let asked: string[] = [];

/** Refuses taking away node `a`, and lines into it, beside the host. */
const guard: EditorExtension = (_element, _store, ctx) => {
  ctx.addPolicy({
    canChange: ({ after }) => {
      asked.push('plugin');
      return (
        after.nodes.some(n => n.id === 'a') || {
          allowed: false,
          reason: 'a stays',
        }
      );
    },
    canConnect: ({ to }) => {
      asked.push('plugin line');
      return to.id !== 'a';
    },
  });
};

type Guarded = (props: {
  store: DiagramStore;
  readOnly: boolean;
  canChange: CanChange;
  canConnect: CanConnect;
}) => ReactElement;

const CANVAS_ALONE: Guarded = ({ store, ...policy }) => (
  <Canvas store={store} extensions={[guard]} {...policy} />
);
const IN_ROOT: Guarded = ({ store, ...policy }) => (
  <EditorRoot store={store} extensions={[guard]} {...policy}>
    <Canvas />
  </EditorRoot>
);

describe('a plugin’s answers beside the host’s in React', () => {
  for (const [name, make] of [
    ['on a canvas alone', CANVAS_ALONE],
    ['inside a root', IN_ROOT],
  ] as const) {
    it(`are kept when the host’s policy props change, ${name}`, async () => {
      asked = [];
      const store = createDiagramStore({ doc: DOC });
      const host = (word: string) => () => {
        asked.push(word);
        return true;
      };
      const lines = () => {
        asked.push('host line');
        return true;
      };
      const show = (p: Parameters<Guarded>[0]) => (
        <StrictMode>{make(p)}</StrictMode>
      );
      let props = {
        store,
        readOnly: false,
        canChange: host('host'),
        canConnect: lines,
      };
      const view = render(show(props));
      await waitFor(() =>
        expect(view.container.querySelector('svg')).not.toBeNull()
      );
      const refused = () =>
        store.run(deleteElements, { ids: ['a'] }).ok &&
        store.getState().doc.nodes.some(n => n.id === 'a');
      expect(refused()).toBe(true);
      expect(asked).toEqual(['plugin']);
      // New props from the host each render, then read-only and back:
      // the plugin's answer stays and the host's newest is asked after it.
      props = { ...props, canChange: host('host2') };
      view.rerender(show(props));
      props = { ...props, readOnly: true };
      view.rerender(show(props));
      expect(store.run(deleteElements, { ids: ['a'] })).toMatchObject({
        refusal: { by: 'readOnly' },
      });
      props = { ...props, readOnly: false };
      view.rerender(show(props));
      asked = [];
      expect(refused()).toBe(true);
      store.run(relabel, { id: 'b', label: 'B2' });
      expect(asked).toEqual(['plugin', 'plugin', 'host2']);
      asked = [];
      expect(store.run(connect, { from: 'b', to: 'a' })).toMatchObject({
        refusal: { by: 'canConnect' },
      });
      store.run(connect, { from: 'a', to: 'b' });
      // The line asked of both, then the change it makes.
      expect(asked).toEqual([
        'plugin line',
        'plugin line',
        'host line',
        'plugin',
        'host2',
      ]);
      // Gone with the editor: the host's alone is asked.
      act(() => view.unmount());
      asked = [];
      store.run(deleteElements, { ids: ['a'] });
      expect(store.getState().doc.nodes.some(n => n.id === 'a')).toBe(false);
      expect(asked).toEqual(['host2']);
    });
  }
});
