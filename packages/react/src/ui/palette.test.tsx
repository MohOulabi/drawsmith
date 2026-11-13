// @vitest-environment happy-dom

import { defaultShapeRegistry } from '@drawsmith/core';
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { Palette } from './palette';
import { Kit, seen, store } from './test-kit';

afterEach(cleanup);

const SHAPES = ['rect', 'diamond', 'ellipse', 'cylinder'];

function options(): string[] {
  return screen.queryAllByRole('option').map(o => o.textContent ?? '');
}

describe('Palette', () => {
  it('draws each shape from its outline, with its name', () => {
    render(
      <Kit store={store()} canvas={false}>
        <Palette shapes={SHAPES} />
      </Kit>
    );
    expect(screen.getByRole('listbox', { name: 'Shapes' })).toBeTruthy();
    expect(options()).toEqual(['Rectangle', 'Diamond', 'Ellipse', 'Cylinder']);
    for (const o of screen.getAllByRole('option'))
      expect(o.querySelector('path')?.getAttribute('d')).toMatch(/^M/);
    // The picture is the node at its default size, scaled by the viewBox,
    // not an outline worked out at the picture's size.
    const rect = screen.getByRole('option', { name: 'Rectangle' });
    expect(rect.querySelector('svg')?.getAttribute('viewBox')).toBe(
      '0 0 138 56'
    );
    expect(rect.querySelector('path')?.getAttribute('d')).toBe(
      defaultShapeRegistry.get('rect').outline(138, 56, { id: '' })
    );
    // A cylinder brings the rim drawn over its body.
    const cylinder = screen.getByRole('option', { name: 'Cylinder' });
    expect(cylinder.querySelectorAll('path')).toHaveLength(2);
  });

  it('filters by name, and says when nothing matches', () => {
    render(
      <Kit store={store()} canvas={false}>
        <Palette shapes={SHAPES} />
      </Kit>
    );
    const search = screen.getByRole('searchbox', { name: 'Search shapes' });
    fireEvent.change(search, { target: { value: 'DIAM' } });
    expect(options()).toEqual(['Diamond']);
    expect(screen.getByRole('status').textContent).toBe('1 shape');
    fireEvent.change(search, { target: { value: 'zzz' } });
    expect(options()).toEqual([]);
    expect(screen.getByText('No shapes match')).toBeTruthy();
    expect(screen.getByRole('status').textContent).toBe('0 shapes');
  });

  it('arms a shape with a click, shows it armed, and lets go', async () => {
    render(
      <Kit store={store()}>
        <Palette shapes={SHAPES} />
      </Kit>
    );
    await waitFor(() => expect(seen.editor).not.toBeNull());
    const diamond = screen.getByRole('option', { name: 'Diamond' });
    fireEvent.click(diamond);
    expect(seen.editor?.place.get()?.shape).toBe('diamond');
    await waitFor(() =>
      expect(diamond.getAttribute('aria-selected')).toBe('true')
    );
    expect(diamond.hasAttribute('data-armed')).toBe(true);
    // A second click on the armed shape lets go of it.
    fireEvent.pointerDown(diamond, { button: 0 });
    fireEvent.click(diamond);
    expect(seen.editor?.place.get()).toBeNull();
    await waitFor(() =>
      expect(diamond.getAttribute('aria-selected')).toBe('false')
    );
  });

  it('adds the focused shape with Enter, and moves with the arrows', async () => {
    const s = store();
    render(
      <Kit store={s}>
        <Palette shapes={SHAPES} />
      </Kit>
    );
    await waitFor(() => expect(seen.editor?.getStatus()).toBe('ok'));
    const list = screen.getByRole('listbox');
    expect(list.tabIndex).toBe(0);
    act(() => list.focus());
    const active = () =>
      document.getElementById(list.getAttribute('aria-activedescendant') ?? '')
        ?.textContent;
    expect(active()).toBe('Rectangle');
    fireEvent.keyDown(list, { key: 'ArrowDown' });
    fireEvent.keyDown(list, { key: 'ArrowRight' });
    expect(active()).toBe('Ellipse');
    fireEvent.keyDown(list, { key: 'End' });
    expect(active()).toBe('Cylinder');
    fireEvent.keyDown(list, { key: 'Home' });
    fireEvent.keyDown(list, { key: 'ArrowRight' });
    expect(active()).toBe('Diamond');
    fireEvent.keyDown(list, { key: 'Enter' });
    const added = s.getState().doc.nodes;
    expect(added).toHaveLength(3);
    expect(added.at(-1)?.shape).toBe('diamond');
    fireEvent.keyDown(list, { key: ' ' });
    expect(s.getState().doc.nodes).toHaveLength(4);
  });

  it('takes a host’s rendering of an item', () => {
    render(
      <Kit store={store()} canvas={false}>
        <Palette
          shapes={['rect']}
          search={false}
          renderItem={(shape, state) => <i>{`${shape.name}:${state.armed}`}</i>}
          itemClassName='mine'
        />
      </Kit>
    );
    expect(screen.queryByRole('searchbox')).toBeNull();
    const option = screen.getByRole('option');
    expect(option.textContent).toBe('rect:false');
    expect(option.className).toBe('drawsmith-ui-palette-item mine');
  });
});
