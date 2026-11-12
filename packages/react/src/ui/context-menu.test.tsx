// @vitest-environment happy-dom
import type { DiagramStore } from '@drawsmith/core/edit';
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { ContextMenu } from './context-menu';
import { Kit, seen, store } from './test-kit';

afterEach(cleanup);

async function setup(
  menu = <ContextMenu />
): Promise<{ store: DiagramStore; svg: SVGSVGElement }> {
  const s = store();
  const { container } = render(<Kit store={s}>{menu}</Kit>);
  await waitFor(() => expect(seen.editor?.getStatus()).toBe('ready'));
  const svg = container.querySelector('svg.ds-diagram') as SVGSVGElement;
  return { store: s, svg };
}

/** Opens the menu as the ContextMenu key does, from the canvas. */
async function openByKey(svg: SVGSVGElement): Promise<HTMLElement> {
  act(() => svg.focus());
  act(() => {
    seen.editor?.openContextMenu();
  });
  const menu = await screen.findByRole('menu');
  await waitFor(() => expect(menu.contains(document.activeElement)).toBe(true));
  return menu;
}

function items(menu: HTMLElement): string[] {
  return [...menu.querySelectorAll('[role="menuitem"]')].map(
    i => i.querySelector('.ds-ui-menuitem-label')?.textContent ?? ''
  );
}

describe('ContextMenu', () => {
  it('offers the commands on a node, with their shortcuts', async () => {
    const { store: s, svg } = await setup();
    act(() => s.select(['a']));
    const menu = await openByKey(svg);
    expect(menu.getAttribute('aria-label')).toBe('Selected element');
    expect(items(menu)).toEqual([
      'Cut',
      'Copy',
      'Duplicate',
      'Delete',
      'Bring forward',
      'Send backward',
      'Group',
      'Frame selection',
      'Lock',
    ]);
    const duplicate = screen.getByRole('menuitem', { name: /Duplicate/ });
    expect(duplicate.getAttribute('aria-keyshortcuts')).toBe('Control+D');
    expect(document.activeElement).toBe(
      screen.getByRole('menuitem', { name: /Cut/ })
    );
    // One node cannot be grouped on its own.
    expect(
      screen
        .getByRole('menuitem', { name: /^Group/ })
        .getAttribute('aria-disabled')
    ).toBe('true');
    fireEvent.click(duplicate);
    expect(s.getState().doc.nodes).toHaveLength(3);
    expect(screen.queryByRole('menu')).toBeNull();
    expect(document.activeElement).toBe(svg);
  });

  it('offers Reset route for one edge with bends', async () => {
    const { store: s, svg } = await setup();
    act(() => s.select(['e']));
    const menu = await openByKey(svg);
    expect(items(menu)).toContain('Reset route');
    fireEvent.click(screen.getByRole('menuitem', { name: /Reset route/ }));
    expect(s.getState().doc.edges[0]?.waypoints).toBeUndefined();
  });

  it('offers fit on empty canvas', async () => {
    const { svg } = await setup();
    const menu = await openByKey(svg);
    expect(menu.getAttribute('aria-label')).toBe('Canvas');
    expect(items(menu)).toEqual(['Fit']);
  });

  it('closes with Escape, Tab and a press outside, giving focus back', async () => {
    const { store: s, svg } = await setup();
    act(() => s.select(['a']));
    let menu = await openByKey(svg);
    fireEvent.keyDown(menu, { key: 'ArrowDown' });
    expect(document.activeElement?.textContent).toContain('Copy');
    fireEvent.keyDown(menu, { key: 'Escape' });
    expect(screen.queryByRole('menu')).toBeNull();
    expect(document.activeElement).toBe(svg);
    expect(seen.editor?.getContextMenu()).toBeNull();

    menu = await openByKey(svg);
    fireEvent.keyDown(menu, { key: 'Tab' });
    expect(screen.queryByRole('menu')).toBeNull();
    expect(document.activeElement).toBe(svg);

    menu = await openByKey(svg);
    fireEvent.pointerDown(document.body);
    expect(screen.queryByRole('menu')).toBeNull();

    menu = await openByKey(svg);
    fireEvent.scroll(window);
    expect(screen.queryByRole('menu')).toBeNull();
  });

  it('opens at the pointer for a right click', async () => {
    const { svg } = await setup();
    fireEvent.contextMenu(svg, { clientX: 300, clientY: 200 });
    const menu = await screen.findByRole('menu');
    await waitFor(() => expect(menu.style.visibility).toBe(''));
    expect(menu.style.left).toBe('300px');
    expect(menu.style.top).toBe('200px');
  });

  it('takes a host’s items as a function of the request', async () => {
    const chosen: string[] = [];
    const { svg } = await setup(
      <ContextMenu>
        {request => (
          <>
            <ContextMenu.Item
              label={`Mine ${request.source}`}
              onSelect={() => chosen.push(request.source)}
            />
            <ContextMenu.Separator />
            <ContextMenu.Item command='duplicate' />
          </>
        )}
      </ContextMenu>
    );
    const menu = await openByKey(svg);
    expect(items(menu)).toEqual(['Mine keyboard', 'Duplicate']);
    fireEvent.click(screen.getByRole('menuitem', { name: /Mine/ }));
    expect(chosen).toEqual(['keyboard']);
  });
});
