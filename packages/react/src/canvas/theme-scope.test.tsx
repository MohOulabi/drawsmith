// @vitest-environment happy-dom
import type { DiagramDoc } from '@drawsmith/core';
import { createDiagramStore } from '@drawsmith/core/edit';
import { createTheme } from '@drawsmith/core/theme';
import { cleanup, render, waitFor } from '@testing-library/react';
import { createRef, type ReactElement } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { themeKey } from '../diagram/input-key';
import { useStyleDefaults } from '../hooks';
import { EditorRoot } from '../parts';
import { Canvas, type CanvasHandle } from './canvas';

afterEach(cleanup);

// No positions, so the session measures and lays the document out itself.
const DOC: DiagramDoc = {
  version: 1,
  nodes: [
    { id: 'a', label: 'Start' },
    { id: 'b', label: 'End' },
  ],
  edges: [{ id: 'ab', from: 'a', to: 'b' }],
};

const THEME = createTheme({
  node: { fontSize: 30, padding: 14, strokeWidth: 3 },
  edge: { fontSize: 11 },
  light: { selection: '#ff00aa' },
});

/** The theme's stylesheet among an element's own children (a canvas also
 *  holds the one for its height). */
function ownStyle(el: Element): string | undefined {
  return (
    [...el.children].find(
      c => c.tagName === 'STYLE' && !c.hasAttribute('data-drawsmith-unsized')
    )?.textContent ?? undefined
  );
}

function Defaults(): null {
  seen.defaults = useStyleDefaults();
  return null;
}
const seen: { defaults?: ReturnType<typeof useStyleDefaults> } = {};

describe('a host theme in the editor', () => {
  it('measures and draws the document with it, scoped to the canvas', async () => {
    const ref = createRef<CanvasHandle>();
    const store = createDiagramStore({ doc: DOC });
    const { container } = render(
      <Canvas store={store} ref={ref} theme={THEME} />
    );
    await waitFor(() =>
      expect(ref.current?.getSession()?.getStatus()).toBe('ok')
    );
    const session = ref.current?.getSession();
    expect(session?.theme).toBe(THEME);
    const node = session
      ?.getScene()
      ?.items.find(i => i.part === 'node' && i.id === 'a');
    expect(JSON.stringify(node)).toContain('"fontSize":30');
    expect(JSON.stringify(node)).toContain('"strokeWidth":3');
    const box = session?.getGeometry()?.nodes.find(n => n.id === 'a');
    expect(box?.h).toBeGreaterThan(56);
    const root = container.firstElementChild as HTMLElement;
    expect(root.getAttribute('data-drawsmith-theme')).toBe(themeKey(THEME));
    expect(ownStyle(root)).toContain('--drawsmith-selection:#ff00aa;');
  });

  it('takes the theme of its EditorRoot, which the hooks read too', async () => {
    const ref = createRef<CanvasHandle>();
    const { container } = render(
      <EditorRoot defaultDoc={DOC} theme={THEME}>
        <Canvas ref={ref} />
        <Defaults />
      </EditorRoot>
    );
    await waitFor(() =>
      expect(ref.current?.getSession()?.getStatus()).toBe('ok')
    );
    expect(ref.current?.getSession()?.theme).toBe(THEME);
    expect(
      (container.firstElementChild as HTMLElement).getAttribute(
        'data-drawsmith-theme'
      )
    ).toBe(themeKey(THEME));
    const store = ref.current?.getSession()?.store;
    store?.select(['ab']);
    await waitFor(() => expect(seen.defaults?.fontSize).toBe(11));
    store?.select(['a']);
    await waitFor(() => expect(seen.defaults?.fontSize).toBe(30));
  });

  it('leaves the colours to the page without a theme', async () => {
    const ref = createRef<CanvasHandle>();
    const { container } = render(
      <Canvas store={createDiagramStore({ doc: DOC })} ref={ref} />
    );
    await waitFor(() =>
      expect(ref.current?.getSession()?.getStatus()).toBe('ok')
    );
    const root = container.firstElementChild as HTMLElement;
    expect(root.hasAttribute('data-drawsmith-theme')).toBe(false);
    expect(ownStyle(root)).toBeUndefined();
    expect(ref.current?.getSession()?.theme).toBeUndefined();
  });

  it('changes theme on a live session, keeping its selection, history and view', async () => {
    const ref = createRef<CanvasHandle>();
    const store = createDiagramStore({ doc: DOC });
    const view = (theme?: typeof THEME): ReactElement => (
      <EditorRoot store={store} {...(theme ? { theme } : {})}>
        <Canvas ref={ref} />
      </EditorRoot>
    );
    const { rerender } = render(view());
    await waitFor(() =>
      expect(ref.current?.getSession()?.getStatus()).toBe('ok')
    );
    const session = ref.current?.getSession();
    // Something to undo, something selected and a view of the reader's own.
    store.apply([{ op: 'update', id: 'a', set: { label: 'Begin' } }]);
    store.select(['b']);
    session?.viewport.zoomTo(1.5);
    const before = session?.viewport.get();
    const wide = () => session?.getGeometry()?.nodes.find(n => n.id === 'a');
    const height = wide()?.h ?? 0;

    rerender(view(THEME));
    await waitFor(() => expect(wide()?.h).toBeGreaterThan(height));
    expect(ref.current?.getSession()).toBe(session);
    expect(session?.theme).toBe(THEME);
    expect(store.getState().selection).toEqual(['b']);
    expect(store.getState().canUndo).toBe(true);
    expect(session?.viewport.get()).toEqual(before);
    const node = session
      ?.getScene()
      ?.items.find(i => i.part === 'node' && i.id === 'a');
    expect(JSON.stringify(node)).toContain('"fontSize":30');

    // The history is the one from before: undoing gives the old label.
    expect(store.undo()).toBe(true);
    expect(store.getState().doc.nodes[0]?.label).toBe('Start');

    // And back to the default theme, in the same session.
    rerender(view());
    await waitFor(() => expect(wide()?.h).toBe(height));
    expect(ref.current?.getSession()).toBe(session);
    expect(session?.theme).toBeUndefined();
  });
});
