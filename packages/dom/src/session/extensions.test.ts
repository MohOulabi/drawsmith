// @vitest-environment happy-dom
/* The door a host's extensions come in by: what the context offers, the
   order they are attached and taken off in, that one that fails is kept
   away from the editor, and that one taken off leaves nothing behind. */

import type { DiagramDoc } from '@drawsmith/core';
import { moveBy } from '@drawsmith/core/edit';
import { describe, expect, it, vi } from 'vitest';
import type { EditorExtension, ExtensionContext } from '../edit';
import { setUpSessions } from './test-session';

const DOC: DiagramDoc = {
  version: 1,
  nodes: [
    { id: 'a', label: 'A', x: 0, y: 0 },
    { id: 'b', label: 'B', x: 240, y: 0 },
  ],
  edges: [],
};

describe('the extension door', () => {
  const s = setUpSessions();

  it('places things over the drawing and follows the view', async () => {
    let ctx: ExtensionContext | null = null;
    const views: number[] = [];
    let atAttach = 0;
    const { editor } = await s.open(DOC, {
      extensions: [
        (_e, _s, c) => {
          ctx = c;
          const stop = c.onView(view => views.push(view.x));
          atAttach = views.length;
          return stop;
        },
      ],
    });
    const c = ctx as ExtensionContext | null;
    if (!c) throw new Error('not attached');
    // Told the view at once, as the picture is.
    expect(atAttach).toBe(1);
    expect(c.toClient(10, 20)).toEqual(editor.viewport.toClient(10, 20));
    const back = c.toCanvas(c.toClient(10, 20).x, c.toClient(10, 20).y);
    expect(back.x).toBeCloseTo(10);
    expect(back.y).toBeCloseTo(20);
    s.runFrames();
    const told = views.length;
    editor.viewport.panBy(30, 0);
    s.runFrames();
    expect(views.slice(told)).toEqual([editor.viewport.get().x]);
  });

  it('keeps an extension that throws away from the editor, warning once', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const log: string[] = [];
    const fine: EditorExtension = () => {
      log.push('fine on');
      return () => log.push('fine off');
    };
    const throwsOnAttach: EditorExtension = () => {
      throw new Error('attach');
    };
    const throwsOnOff: EditorExtension = () => () => {
      throw new Error('off');
    };
    const throwsWhenShown: EditorExtension = (_e, _s, ctx) =>
      ctx.onShown(() => {
        throw new Error('shown');
      });
    const { store, editor } = await s.open(DOC, {
      extensions: [throwsOnAttach, throwsOnOff, throwsWhenShown, fine],
    });
    expect(log).toEqual(['fine on']);
    // The editor still draws what changes.
    store.run(moveBy, { ids: ['a'], by: { x: 20, y: 0 } });
    store.run(moveBy, { ids: ['a'], by: { x: 20, y: 0 } });
    await vi.waitFor(() => {
      s.runFrames();
      const a = editor.getGeometry()?.nodes.find(n => n.id === 'a');
      expect(a?.x).toBe(40);
    });
    // The same list again attaches nothing again.
    editor.setDefinitions({
      extensions: [throwsOnAttach, throwsOnOff, throwsWhenShown, fine],
    });
    editor.destroy();
    expect(log).toEqual(['fine on', 'fine off']);
    const said = warn.mock.calls.map(c => String(c[0]));
    expect(said).toHaveLength(3);
    expect(
      said.every(w => w.startsWith('drawsmith: the editor extension'))
    ).toBe(true);
  });

  it('lets go of what an extension listened to once it is taken off', async () => {
    const heard: string[] = [];
    let ctx: ExtensionContext | null = null;
    // Listens through its context and forgets to stop.
    const forgetful: EditorExtension = (_e, _s, c) => {
      ctx = c;
      c.onShown(() => heard.push('shown'));
      c.onView(() => heard.push('view'));
      c.onPortClick(() => heard.push('click'), { ghost: true });
      return () => {};
    };
    const { store, editor } = await s.open(DOC, { extensions: [forgetful] });
    editor.setDefinitions({ extensions: [] });
    heard.length = 0;
    store.run(moveBy, { ids: ['a'], by: { x: 20, y: 0 } });
    editor.viewport.panBy(30, 0);
    await vi.waitFor(() => {
      s.runFrames();
      const a = editor.getGeometry()?.nodes.find(n => n.id === 'a');
      expect(a?.x).toBe(20);
    });
    expect(heard).toEqual([]);
    // A context kept past its extension does nothing.
    const c = ctx as ExtensionContext | null;
    store.select(['a']);
    expect(c?.perform({ type: 'command', name: 'deleteElements' })).toBe(false);
    expect(store.getState().doc.nodes).toHaveLength(2);
    expect(c?.onShown(() => heard.push('late'))).toBeTypeOf('function');
    store.run(moveBy, { ids: ['a'], by: { x: 20, y: 0 } });
    s.runFrames();
    expect(heard).toEqual([]);
  });

  it('attaches in the order given, and takes off before it attaches', async () => {
    const log: string[] = [];
    const named = (name: string): EditorExtension => {
      const extension: EditorExtension = () => {
        log.push(`${name} on`);
        return () => log.push(`${name} off`);
      };
      return extension;
    };
    const [a, b, c] = [named('a'), named('b'), named('c')];
    const { editor } = await s.open(DOC, { extensions: [a, b] });
    expect(log.splice(0)).toEqual(['a on', 'b on']);
    // One that replaces another finds it gone.
    editor.setDefinitions({ extensions: [a, c] });
    expect(log.splice(0)).toEqual(['b off', 'c on']);
    editor.setDefinitions({ extensions: [b, a, c] });
    expect(log.splice(0)).toEqual(['b on']);
    // Taken off last in the list first.
    editor.destroy();
    expect(log.splice(0)).toEqual(['c off', 'a off', 'b off']);
  });

  it('takes an extension with nothing to undo', async () => {
    // Nothing to give back: the element's mark goes with the element.
    const marks: EditorExtension = element => {
      element.dataset.marked = '';
    };
    const { editor } = await s.open(DOC, { extensions: [marks] });
    expect(s.svg().dataset.marked).toBe('');
    editor.destroy();
  });
});
