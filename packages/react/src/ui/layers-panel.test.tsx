// @vitest-environment happy-dom
import type { DiagramDoc } from '@drawsmith/core';
import { rebind } from '@drawsmith/react/edit';
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { LayersPanel } from './layers-panel';
import { Kit, store } from './test-kit';

afterEach(cleanup);

/** A frame holding two nodes, an edge, and a node outside. */
const DOC: DiagramDoc = {
  version: 1,
  nodes: [
    { id: 'a', label: 'Start', group: 'g', x: 0, y: 0 },
    { id: 'b', label: 'End', group: 'g', x: 200, y: 0 },
    { id: 'c', label: 'Cache', name: 'Store', x: 0, y: 200 },
  ],
  edges: [{ id: 'e', from: 'a', to: 'b', label: 'calls' }],
  groups: [{ id: 'g', label: 'Box' }],
} as DiagramDoc;

function setup(doc: DiagramDoc = DOC) {
  const s = store(doc);
  render(
    <Kit store={s} canvas={false}>
      <LayersPanel />
    </Kit>
  );
  const tree = screen.getByRole('tree', { name: 'Layers' });
  return { s, tree };
}

function rows(): string[] {
  return screen
    .getAllByRole('treeitem')
    .map(r => r.getAttribute('aria-label') ?? '');
}

/** The name of the row the keyboard is on. */
function active(tree: HTMLElement): string | null {
  const id = tree.getAttribute('aria-activedescendant');
  return id
    ? (document.getElementById(id)?.getAttribute('aria-label') ?? null)
    : null;
}

const key = (tree: HTMLElement, k: string, more: object = {}) =>
  fireEvent.keyDown(tree, { key: k, ...more });

describe('LayersPanel', () => {
  it('lists the elements front first, members under their frame', () => {
    setup();
    expect(rows()).toEqual(['Store', 'calls', 'Box', 'End', 'Start']);
    const box = screen.getByRole('treeitem', { name: 'Box' });
    expect(box.getAttribute('aria-expanded')).toBe('true');
    expect(box.getAttribute('aria-level')).toBe('1');
    const start = screen.getByRole('treeitem', { name: 'Start' });
    expect(start.getAttribute('aria-level')).toBe('2');
    expect(start.getAttribute('aria-posinset')).toBe('2');
    expect(start.getAttribute('aria-setsize')).toBe('2');
  });

  it('follows the tree view keys', () => {
    const { tree } = setup();
    act(() => tree.focus());
    fireEvent.focus(tree);
    expect(active(tree)).toBe('Store');
    key(tree, 'ArrowDown');
    key(tree, 'ArrowDown');
    expect(active(tree)).toBe('Box');
    key(tree, 'ArrowLeft');
    expect(rows()).toEqual(['Store', 'calls', 'Box']);
    expect(
      screen
        .getByRole('treeitem', { name: 'Box' })
        .getAttribute('aria-expanded')
    ).toBe('false');
    key(tree, 'ArrowRight');
    expect(rows()).toHaveLength(5);
    key(tree, 'ArrowRight');
    expect(active(tree)).toBe('End');
    key(tree, 'ArrowLeft');
    expect(active(tree)).toBe('Box');
    key(tree, 'End');
    expect(active(tree)).toBe('Start');
    key(tree, 'Home');
    expect(active(tree)).toBe('Store');
    // Typing goes to the next row whose name starts with the letter.
    key(tree, 's');
    expect(active(tree)).toBe('Start');
  });

  it('mirrors Right and Left right to left', () => {
    const s = store(DOC);
    render(
      <div dir='rtl'>
        <Kit store={s} canvas={false}>
          <LayersPanel />
        </Kit>
      </div>
    );
    const tree = screen.getByRole('tree');
    act(() => tree.focus());
    fireEvent.focus(tree);
    key(tree, 'End');
    key(tree, 'ArrowRight');
    expect(active(tree)).toBe('Box');
    key(tree, 'ArrowRight');
    expect(rows()).toHaveLength(3);
    key(tree, 'ArrowLeft');
    expect(rows()).toHaveLength(5);
  });

  it('selects from the tree, and shows the canvas’s selection', () => {
    const { s, tree } = setup();
    fireEvent.click(screen.getByRole('treeitem', { name: 'Start' }));
    expect(s.getState().selection).toEqual(['a']);
    fireEvent.click(screen.getByRole('treeitem', { name: 'Store' }), {
      shiftKey: true,
    });
    expect(s.getState().selection).toEqual(['a', 'c']);
    act(() => tree.focus());
    key(tree, 'Home');
    key(tree, 'ArrowDown');
    key(tree, 'Enter');
    expect(s.getState().selection).toEqual(['e']);

    act(() => s.select(['b']));
    const end = screen.getByRole('treeitem', { name: 'End' });
    expect(end.getAttribute('aria-selected')).toBe('true');
    expect(end.hasAttribute('data-selected')).toBe(true);
    expect(active(tree)).toBe('End');
    expect(
      screen
        .getByRole('treeitem', { name: 'Start' })
        .getAttribute('aria-selected')
    ).toBe('false');
  });

  it('hides and locks from a row, by its buttons and by the keys', () => {
    const { s, tree } = setup();
    const start = screen.getByRole('treeitem', { name: 'Start' });
    const hide = within(start).getByRole('button', { name: 'Hide' });
    expect(hide.getAttribute('aria-keyshortcuts')).toBe('Control+Shift+H');
    fireEvent.click(hide);
    expect(s.getState().doc.nodes[0]?.hidden).toBe(true);
    expect(s.getState().selection).toEqual([]);
    expect(
      within(screen.getByRole('treeitem', { name: 'Start' }))
        .getByRole('button', { name: 'Hide' })
        .getAttribute('aria-pressed')
    ).toBe('true');
    fireEvent.click(
      within(screen.getByRole('treeitem', { name: 'Start' })).getByRole(
        'button',
        { name: 'Lock' }
      )
    );
    expect(s.getState().doc.nodes[0]?.locked).toBe(true);

    act(() => tree.focus());
    key(tree, 'Home');
    key(tree, 'H', { ctrlKey: true, shiftKey: true });
    expect(s.getState().doc.nodes[2]?.hidden).toBe(true);
    key(tree, 'L', { ctrlKey: true, shiftKey: true });
    expect(s.getState().doc.nodes[2]?.locked).toBe(true);
  });

  it('hides and locks a row by the keys the host bound, and names them', () => {
    const s = store(DOC);
    render(
      <Kit
        store={s}
        canvas={false}
        bindings={d =>
          rebind(rebind(d, 'setHidden', 'Alt+J'), 'setLocked', 'Alt+K')
        }
      >
        <LayersPanel />
      </Kit>
    );
    const tree = screen.getByRole('tree', { name: 'Layers' });
    const start = screen.getByRole('treeitem', { name: 'Start' });
    expect(
      within(start)
        .getByRole('button', { name: 'Hide' })
        .getAttribute('aria-keyshortcuts')
    ).toBe('Alt+J');
    act(() => tree.focus());
    key(tree, 'Home');
    // The default chord no longer hides.
    key(tree, 'H', { ctrlKey: true, shiftKey: true });
    expect(s.getState().doc.nodes[2]?.hidden).toBeUndefined();
    key(tree, 'j', { altKey: true });
    expect(s.getState().doc.nodes[2]?.hidden).toBe(true);
    key(tree, 'k', { altKey: true });
    expect(s.getState().doc.nodes[2]?.locked).toBe(true);
    // Only the row's element: nothing else is selected or changed.
    expect(s.getState().doc.nodes[0]?.hidden).toBeUndefined();
  });

  it('names an unlabelled edge by its ends', () => {
    setup({
      ...DOC,
      edges: [{ id: 'e', from: 'a', to: 'c' }],
    } as DiagramDoc);
    expect(rows()).toContain('Start to Store');
  });

  it('renames in place: a label, a frame’s title, or a name of its own', () => {
    const { s, tree } = setup();
    act(() => tree.focus());
    key(tree, 'End');
    key(tree, 'F2');
    const field = screen.getByRole('textbox', { name: 'Rename Start' });
    fireEvent.change(field, { target: { value: 'Begin' } });
    // Safari's Enter that confirms a composition: key code 229, after the
    // composition has ended. It finishes nothing.
    fireEvent.keyDown(field, { key: 'Enter', keyCode: 229 });
    expect(s.getState().doc.nodes[0]?.label).toBe('Start');
    expect(screen.getByRole('textbox', { name: 'Rename Start' })).toBe(field);
    fireEvent.keyDown(field, { key: 'Enter' });
    expect(s.getState().doc.nodes[0]?.label).toBe('Begin');
    expect(screen.queryByRole('textbox')).toBeNull();

    fireEvent.doubleClick(screen.getByRole('treeitem', { name: 'Box' }));
    const title = screen.getByRole('textbox', { name: 'Rename Box' });
    fireEvent.change(title, { target: { value: 'Frame' } });
    fireEvent.blur(title);
    expect(s.getState().doc.groups?.[0]?.label).toBe('Frame');

    fireEvent.doubleClick(screen.getByRole('treeitem', { name: 'Store' }));
    const own = screen.getByRole('textbox', { name: 'Rename Store' });
    fireEvent.change(own, { target: { value: 'Shelf' } });
    fireEvent.keyDown(own, { key: 'Enter' });
    expect(s.getState().doc.nodes[2]).toMatchObject({
      name: 'Shelf',
      label: 'Cache',
    });

    // Escape leaves it as it was.
    fireEvent.doubleClick(screen.getByRole('treeitem', { name: 'End' }));
    const end = screen.getByRole('textbox', { name: 'Rename End' });
    fireEvent.change(end, { target: { value: 'Stop' } });
    fireEvent.keyDown(end, { key: 'Escape' });
    expect(s.getState().doc.nodes[1]?.label).toBe('End');
  });

  it('moves a row in paint order with Alt and the arrows', () => {
    const { s, tree } = setup();
    act(() => tree.focus());
    key(tree, 'End');
    expect(active(tree)).toBe('Start');
    key(tree, 'ArrowUp', { altKey: true });
    expect(s.getState().doc.nodes.map(n => n.id)).toEqual(['b', 'a', 'c']);
    expect(rows()).toEqual(['Store', 'calls', 'Box', 'Start', 'End']);
    expect(active(tree)).toBe('Start');
    act(() => {
      s.undo();
    });
    expect(s.getState().doc.nodes.map(n => n.id)).toEqual(['a', 'b', 'c']);
  });

  it('moves a row by dragging it over another in the same list', () => {
    const { s } = setup();
    const start = screen.getByRole('treeitem', { name: 'Start' });
    // Rows are 32 pixels tall: Start is the fifth, End the fourth.
    fireEvent.pointerDown(start, { button: 0, clientY: 4 * 32 + 16 });
    fireEvent.pointerMove(window, { clientY: 3 * 32 + 10 });
    const line = document.querySelector(
      '.drawsmith-ui-layers-drop'
    ) as HTMLElement;
    expect(line).not.toBeNull();
    expect(line.style.insetBlockStart).toBe(`${3 * 32 - 1}px`);
    fireEvent.pointerUp(window, { clientY: 3 * 32 + 10 });
    fireEvent.click(start);
    expect(s.getState().doc.nodes.map(n => n.id)).toEqual(['b', 'a', 'c']);
    // The click that ends a drag selects nothing.
    expect(s.getState().selection).toEqual([]);
    // Not into another list.
    fireEvent.pointerDown(screen.getByRole('treeitem', { name: 'Store' }), {
      button: 0,
      clientY: 16,
    });
    fireEvent.pointerMove(window, { clientY: 32 + 16 });
    expect(document.querySelector('.drawsmith-ui-layers-drop')).toBeNull();
    fireEvent.pointerUp(window, { clientY: 32 + 16 });
  });

  it('draws only the rows in view of 2,000, and each row only when it changes', () => {
    const nodes = Array.from({ length: 2000 }, (_, i) => ({
      id: `n${i}`,
      label: `Node ${i}`,
      x: (i % 50) * 160,
      y: Math.floor(i / 50) * 100,
    }));
    const s = store({ version: 1, nodes, edges: [] } as DiagramDoc);
    let drawn = 0;
    const count = () => {
      drawn++;
      return undefined;
    };
    render(
      <Kit store={s} canvas={false}>
        <LayersPanel rowClassName={count} />
      </Kit>
    );
    const tree = screen.getByRole('tree');
    const shown = screen.getAllByRole('treeitem');
    expect(shown.length).toBeGreaterThan(10);
    expect(shown.length).toBeLessThan(40);
    expect(shown[0]?.getAttribute('aria-label')).toBe('Node 1999');
    const spacer = tree.firstElementChild as HTMLElement;
    expect(spacer.style.blockSize).toBe(`${2000 * 32}px`);

    // A change to one element draws its row again and no other.
    drawn = 0;
    act(() => {
      s.run(
        (_ctx, args: { label: string }) => ({
          ops: [{ op: 'update', id: 'n1995', set: { label: args.label } }],
        }),
        { label: 'Changed' }
      );
    });
    expect(drawn).toBe(1);
    expect(screen.getByRole('treeitem', { name: 'Changed' })).toBeTruthy();

    // Selecting far down brings its row into view, without focus.
    act(() => s.select(['n3']));
    expect(tree.scrollTop).toBeGreaterThan(1900 * 32);
    fireEvent.scroll(tree);
    expect(screen.getByRole('treeitem', { name: 'Node 3' })).toBeTruthy();
    expect(screen.getAllByRole('treeitem').length).toBeLessThan(40);
    expect(document.activeElement).not.toBe(tree);
  });
});
