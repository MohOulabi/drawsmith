// @vitest-environment happy-dom
/* A host's definitions on a running editor: each new list of shapes, layouts,
   rules, commands or extensions, and new icons, reaches the session in
   hand, which keeps the selection, the history and the view. Extensions
   reach the session from the root as from the canvas. */

import type { DiagramDoc, Rule } from '@drawsmith/core';
import {
  type CommandEntry,
  createDiagramStore,
  type DiagramStore,
  moveBy,
} from '@drawsmith/core/edit';
import type { IconSet } from '@drawsmith/core/svg';
import { act, cleanup, render, waitFor } from '@testing-library/react';
import { createRef, type ReactElement, type RefObject } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import type { EditorBaseOptions, EditorExtension } from '../editor/session';
import { EditorRoot } from '../parts';
import { COLUMN, HEX, HEX_PATH } from '../test-parts';
import { Canvas, type CanvasHandle } from './canvas';

afterEach(cleanup);

const DOC: DiagramDoc = {
  version: 1,
  nodes: [
    { id: 'a', shape: 'custom:hex', label: 'Start', x: 0, y: 0 },
    { id: 'b', label: 'End', x: 240, y: 0 },
  ],
  edges: [{ id: 'ab', from: 'a', to: 'b' }],
};

const NO_ICONS: IconSet = { has: () => false, get: () => undefined };
const RULES: readonly Rule[] = [{ name: 'custom:none', check: () => [] }];
const COMMANDS: readonly CommandEntry[] = [
  { name: 'custom:nothing', run: () => ({ ops: [] }) },
];
/** How many times the extension below is attached now. */
let attachedNow = 0;
const COUNTED: EditorExtension = () => {
  attachedNow += 1;
  return () => {
    attachedNow -= 1;
  };
};

/** What a running editor keeps across a change of its definitions. */
function kept(store: DiagramStore, ref: RefObject<CanvasHandle | null>) {
  const session = ref.current?.getSession();
  const state = store.getState();
  return {
    session,
    selection: state.selection,
    undo: state.history.undo.length,
    view: session?.viewport.get(),
  };
}

/** Edits, selects and zooms, then gives the definitions one change at a time,
 *  finding the same session, selection, undo and view after each. */
async function holdsAcross(
  make: (parts: EditorBaseOptions) => ReactElement,
  ref: RefObject<CanvasHandle | null>,
  store: DiagramStore
): Promise<void> {
  const { rerender, container } = render(make({}));
  await waitFor(() =>
    expect(ref.current?.getSession()?.getStatus()).toBe('ok')
  );
  act(() => {
    store.select(['b']);
    store.run(moveBy, { by: { x: 20, y: 0 } });
    ref.current?.zoomTo(2);
  });
  await waitFor(() =>
    expect(ref.current?.getSession()?.viewport.get().zoom).toBe(2)
  );
  const before = kept(store, ref);
  expect(before.undo).toBe(1);
  expect(container.innerHTML).not.toContain(HEX_PATH);

  let parts: EditorBaseOptions = {};
  const steps: EditorBaseOptions[] = [
    { shapes: [HEX] },
    { layouts: [COLUMN] },
    { icons: NO_ICONS },
    { rules: RULES },
    { commands: COMMANDS },
    { extensions: [COUNTED] },
  ];
  for (const step of steps) {
    parts = { ...parts, ...step };
    rerender(make(parts));
    await waitFor(() =>
      expect(ref.current?.getSession()?.getStatus()).toBe('ok')
    );
    expect(ref.current?.getSession()).toBe(before.session);
    expect(kept(store, ref)).toEqual(before);
  }
  await waitFor(() => expect(container.innerHTML).toContain(HEX_PATH));
  expect(kept(store, ref)).toEqual(before);
  expect(attachedNow).toBe(1);
  // A new array of the same extension leaves it attached; an empty one
  // takes it off.
  rerender(make({ ...parts, extensions: [COUNTED] }));
  expect(attachedNow).toBe(1);
  rerender(make({ ...parts, extensions: [] }));
  expect(attachedNow).toBe(0);
  expect(ref.current?.getSession()).toBe(before.session);
  expect(kept(store, ref)).toEqual(before);
  const session = ref.current?.getSession();
  expect(session?.rules).toBe(RULES);
  // The host's command is found by name in the session it was given to.
  expect(() =>
    session?.perform({ type: 'command', name: 'custom:nothing' })
  ).not.toThrow();
}

describe("a host's definitions on a running editor", () => {
  it('reach the session in hand from EditorRoot', async () => {
    const store = createDiagramStore({ doc: DOC });
    const ref = createRef<CanvasHandle>();
    await holdsAcross(
      parts => (
        <EditorRoot store={store} {...parts}>
          <Canvas ref={ref} />
        </EditorRoot>
      ),
      ref,
      store
    );
  });

  it('reach the session in hand from Canvas', async () => {
    const store = createDiagramStore({ doc: DOC });
    const ref = createRef<CanvasHandle>();
    await holdsAcross(
      parts => <Canvas store={store} ref={ref} {...parts} />,
      ref,
      store
    );
  });

  it('give extensions from EditorRoot to the session', async () => {
    const store = createDiagramStore({ doc: DOC });
    const seen: string[] = [];
    const extension: EditorExtension = element => {
      seen.push(element.tagName.toLowerCase());
      return () => seen.push('off');
    };
    const { unmount } = render(
      <EditorRoot store={store} extensions={[extension]}>
        <Canvas />
      </EditorRoot>
    );
    await waitFor(() => expect(seen).toEqual(['svg']));
    unmount();
    expect(seen).toEqual(['svg', 'off']);
  });
});
