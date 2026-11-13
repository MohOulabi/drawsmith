// @vitest-environment happy-dom
import type { DiagramDoc } from '@drawsmith/core';
import { MIXED } from '@drawsmith/react/edit';
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import type { ColorPickerProps } from './fields';
import { Inspector } from './inspector';
import { Kit, store } from './test-kit';

afterEach(cleanup);

/** Two sized nodes with different fills, an edge and a frame round
 *  nothing. */
const SIZED: DiagramDoc = {
  version: 1,
  nodes: [
    {
      id: 'a',
      label: 'Start',
      x: 0,
      y: 0,
      w: 120,
      h: 60,
      style: { fill: 'teal' },
    },
    {
      id: 'b',
      label: 'End',
      x: 240,
      y: 0,
      w: 120,
      h: 60,
      style: { fill: 'rose' },
    },
  ],
  edges: [{ id: 'e', from: 'a', to: 'b' }],
  groups: [{ id: 'g', label: 'Box', x: -40, y: -40, w: 480, h: 160 }],
} as DiagramDoc;

function setup(
  doc: DiagramDoc = SIZED,
  picker?: (p: ColorPickerProps) => null | React.ReactElement
) {
  const s = store(doc);
  render(
    <Kit store={s} canvas={false}>
      <Inspector {...(picker ? { colorPicker: picker } : {})} />
    </Kit>
  );
  return s;
}

/** The names of the inspector's sections, in order. */
function sections(): string[] {
  return [...document.querySelectorAll('legend')].map(l => l.textContent ?? '');
}

function fill(id: string, s: ReturnType<typeof store>): unknown {
  return s.getState().doc.nodes.find(n => n.id === id)?.style?.fill;
}

/** The values the host's picker below was drawn with. */
const pickerSaw: unknown[] = [];

/** A host's own colour picker: the browser's. */
function Picker(p: ColorPickerProps) {
  pickerSaw.push(p.value);
  return (
    <input
      type='color'
      aria-label={`${p.label} picker`}
      value={
        typeof p.value === 'string' && p.value.startsWith('#')
          ? p.value
          : '#000000'
      }
      onChange={e => p.onChange(e.target.value as `#${string}`)}
    />
  );
}

describe('Inspector', () => {
  it('shows the diagram with nothing selected', () => {
    setup();
    expect(sections()).toEqual(['Diagram']);
    expect(screen.getByRole('combobox', { name: 'Direction' })).toBeTruthy();
    expect(screen.getByRole('group', { name: 'Background' })).toBeTruthy();
    expect(screen.queryByRole('group', { name: 'Fill' })).toBeNull();
  });

  it('turns the grid on, off and to lines, and sizes it while it is on', () => {
    const s = setup();
    const grid = screen.getByRole('combobox', {
      name: 'Grid',
    }) as HTMLSelectElement;
    expect(grid.value).toBe('none');
    expect([...grid.options].map(o => o.textContent)).toEqual([
      'Off',
      'Dots',
      'Lines',
    ]);
    expect(screen.queryByRole('spinbutton', { name: 'Grid size' })).toBeNull();
    fireEvent.change(grid, { target: { value: 'dots' } });
    expect(s.getState().doc.meta?.editor).toEqual({ grid: 'dots' });
    const size = screen.getByRole('spinbutton', {
      name: 'Grid size',
    }) as HTMLInputElement;
    expect(size.value).toBe('10');
    fireEvent.change(size, { target: { value: '24' } });
    fireEvent.keyDown(size, { key: 'Enter' });
    expect(s.getState().doc.meta?.editor).toEqual({
      grid: 'dots',
      gridSize: 24,
    });
    fireEvent.focus(size);
    fireEvent.keyDown(size, { key: 'ArrowUp' });
    fireEvent.keyDown(size, { key: 'ArrowUp' });
    expect(s.getState().doc.meta?.editor).toMatchObject({ gridSize: 26 });
    // The run of arrow keys is one step.
    act(() => {
      s.undo();
    });
    expect(s.getState().doc.meta?.editor).toMatchObject({ gridSize: 24 });
    fireEvent.change(grid, { target: { value: 'lines' } });
    expect(s.getState().doc.meta?.editor).toMatchObject({ grid: 'lines' });
    fireEvent.change(grid, { target: { value: 'none' } });
    expect(s.getState().doc.meta?.editor).toEqual({ gridSize: 24 });
    expect(screen.queryByRole('spinbutton', { name: 'Grid size' })).toBeNull();
  });

  it('shows only the fields that apply to what is selected', () => {
    const s = setup();
    act(() => s.select(['a']));
    expect(sections()).toEqual([
      'Text',
      'Shape',
      'Colour',
      'Line',
      'Size and place',
      'Arrange',
    ]);
    expect(
      (screen.getByRole('textbox', { name: 'Label' }) as HTMLTextAreaElement)
        .value
    ).toBe('Start');
    expect(screen.getByRole('group', { name: 'Fill' })).toBeTruthy();
    expect(screen.queryByRole('combobox', { name: 'Routing' })).toBeNull();
    // One element: no aligning.
    expect(screen.queryByRole('button', { name: 'Align left' })).toBeNull();

    act(() => s.select(['e']));
    expect(sections()).toEqual(['Text', 'Colour', 'Line', 'Arrange']);
    expect(screen.queryByRole('group', { name: 'Fill' })).toBeNull();
    expect(screen.getByRole('combobox', { name: 'Routing' })).toBeTruthy();
    expect(screen.getByRole('combobox', { name: 'End marker' })).toBeTruthy();
    expect(screen.queryByRole('combobox', { name: 'Shape' })).toBeNull();

    act(() => s.select(['g']));
    expect(sections()).toContain('Frame');
    expect(
      (screen.getByRole('textbox', { name: 'Title' }) as HTMLInputElement).value
    ).toBe('Box');

    act(() => s.select(['a', 'b']));
    expect(screen.getByRole('button', { name: 'Align left' })).toBeTruthy();
    expect(screen.queryByRole('textbox', { name: 'Label' })).toBeNull();
    expect(sections()).not.toContain('Size and place');
  });

  it('shows a mixed value as mixed, and sets it for all in one step', () => {
    const s = setup();
    act(() => s.select(['a', 'b']));
    const group = screen.getByRole('group', { name: /^Fill/ });
    expect(group.closest('[data-mixed]')).not.toBeNull();
    expect(screen.getAllByText('Mixed').length).toBeGreaterThan(0);
    expect(
      within(group)
        .getAllByRole('button')
        .filter(b => b.getAttribute('aria-pressed') === 'true')
    ).toEqual([]);
    fireEvent.click(within(group).getByRole('button', { name: 'Violet' }));
    expect([fill('a', s), fill('b', s)]).toEqual(['violet', 'violet']);
    expect(
      within(screen.getByRole('group', { name: 'Fill' }))
        .getByRole('button', { name: 'Violet' })
        .getAttribute('aria-pressed')
    ).toBe('true');
    act(() => {
      s.undo();
    });
    expect([fill('a', s), fill('b', s)]).toEqual(['teal', 'rose']);
  });

  it('sets a palette key from a swatch and clears it with Default', () => {
    const s = setup();
    act(() => s.select(['a']));
    const group = screen.getByRole('group', { name: 'Fill' });
    expect(
      within(group)
        .getByRole('button', { name: 'Teal' })
        .getAttribute('aria-pressed')
    ).toBe('true');
    fireEvent.click(within(group).getByRole('button', { name: 'Amber' }));
    expect(fill('a', s)).toBe('amber');
    fireEvent.click(within(group).getByRole('button', { name: 'Default' }));
    expect(fill('a', s)).toBeUndefined();
  });

  it('draws the host’s picker in the slot, which sets the colour', () => {
    pickerSaw.length = 0;
    const s = setup(SIZED, Picker);
    act(() => s.select(['a', 'b']));
    expect(pickerSaw).toContain(MIXED);
    fireEvent.change(screen.getByLabelText('Fill picker'), {
      target: { value: '#ff0000' },
    });
    expect([fill('a', s), fill('b', s)]).toEqual(['#ff0000', '#ff0000']);
  });

  it('commits text on Enter as one undo step, and Escape puts it back', () => {
    const s = setup();
    act(() => s.select(['a']));
    const label = screen.getByRole('textbox', {
      name: 'Label',
    }) as HTMLTextAreaElement;
    fireEvent.change(label, { target: { value: 'Begin' } });
    expect(s.getState().doc.nodes[0]?.label).toBe('Start');
    fireEvent.keyDown(label, { key: 'Escape' });
    expect(label.value).toBe('Start');
    fireEvent.blur(label);
    expect(s.getState().doc.nodes[0]?.label).toBe('Start');
    expect(s.getState().canUndo).toBe(false);

    fireEvent.change(label, { target: { value: 'Begin' } });
    // Safari's Enter that confirms a composition: key code 229, after the
    // composition has ended. It sets nothing.
    fireEvent.keyDown(label, { key: 'Enter', keyCode: 229 });
    expect(s.getState().doc.nodes[0]?.label).toBe('Start');
    fireEvent.keyDown(label, { key: 'Enter' });
    expect(s.getState().doc.nodes[0]?.label).toBe('Begin');
    act(() => {
      s.undo();
    });
    expect(s.getState().doc.nodes[0]?.label).toBe('Start');
    expect(s.getState().canUndo).toBe(false);
  });

  it('sets a number on leaving the field, and steps it with the arrows', () => {
    const s = setup();
    act(() => s.select(['a']));
    const width = screen.getByRole('spinbutton', {
      name: 'Width',
    }) as HTMLInputElement;
    expect(width.value).toBe('120');
    fireEvent.change(width, { target: { value: '200' } });
    fireEvent.blur(width);
    expect(s.getState().doc.nodes[0]?.w).toBe(200);
    fireEvent.focus(width);
    fireEvent.keyDown(width, { key: 'ArrowUp' });
    fireEvent.keyDown(width, { key: 'ArrowUp' });
    fireEvent.keyDown(width, { key: 'ArrowUp', shiftKey: true });
    expect(s.getState().doc.nodes[0]?.w).toBe(212);
    // The run of arrow keys is one step.
    act(() => {
      s.undo();
    });
    expect(s.getState().doc.nodes[0]?.w).toBe(200);
    act(() => {
      s.undo();
    });
    expect(s.getState().doc.nodes[0]?.w).toBe(120);
    // A moved node keeps its size.
    const x = screen.getByRole('spinbutton', { name: 'X' });
    fireEvent.change(x, { target: { value: '30' } });
    fireEvent.keyDown(x, { key: 'Enter' });
    expect(s.getState().doc.nodes[0]).toMatchObject({ x: 30, w: 120 });
  });

  it('shows the theme’s default while unset, and steps a style from it in one undo step', () => {
    const s = setup();
    act(() => s.select(['a']));
    const size = screen.getByRole('spinbutton', {
      name: 'Text size',
    }) as HTMLInputElement;
    expect(size.value).toBe('');
    expect(size.placeholder).toBe('14.5');
    expect(
      (
        screen.getByRole('spinbutton', {
          name: 'Line width',
        }) as HTMLInputElement
      ).placeholder
    ).toBe('1.4');
    // A node's corners are its shape's, so no number is shown for them.
    expect(
      (
        screen.getByRole('spinbutton', {
          name: 'Corner radius',
        }) as HTMLInputElement
      ).placeholder
    ).toBe('');
    fireEvent.focus(size);
    fireEvent.keyDown(size, { key: 'ArrowUp' });
    fireEvent.keyDown(size, { key: 'ArrowUp' });
    expect(s.getState().doc.nodes[0]?.style?.fontSize).toBe(16.5);
    act(() => {
      s.undo();
    });
    expect(s.getState().doc.nodes[0]?.style?.fontSize).toBeUndefined();
    // An edge and a node together share no text size.
    act(() => s.select(['a', 'e']));
    expect(
      (
        screen.getByRole('spinbutton', {
          name: 'Text size',
        }) as HTMLInputElement
      ).placeholder
    ).toBe('');
  });

  it('aligns, hides and locks the selection', () => {
    const s = setup();
    act(() => s.select(['a', 'b']));
    fireEvent.click(screen.getByRole('button', { name: 'Align bottom' }));
    fireEvent.click(screen.getByRole('button', { name: 'Hide' }));
    expect(s.getState().doc.nodes.every(n => n.hidden)).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Show' }));
    expect(s.getState().doc.nodes.some(n => n.hidden)).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'Lock' }));
    expect(s.getState().doc.nodes.every(n => n.locked)).toBe(true);
  });

  it('lets a host lay out its own inspector from the parts', () => {
    const s = store(SIZED);
    const set: unknown[] = [];
    render(
      <Kit store={s} canvas={false}>
        <Inspector className={st => (st.empty ? 'none' : 'some')}>
          <Inspector.Section label='Mine'>
            <Inspector.Toggle
              label='Flag'
              value={MIXED}
              onChange={v => set.push(v)}
            />
            <Inspector.Select
              label='Pick'
              value={null}
              none='Nothing'
              options={[{ value: 'one', label: 'One' }]}
              onChange={v => set.push(v)}
            />
          </Inspector.Section>
        </Inspector>
      </Kit>
    );
    const panel = screen.getByRole('region', { name: 'Inspector' });
    expect(panel.className).toBe('drawsmith-ui-inspector none');
    const flag = screen.getByRole('checkbox', { name: 'Flag' });
    expect((flag as HTMLInputElement).indeterminate).toBe(true);
    fireEvent.click(flag);
    fireEvent.change(screen.getByRole('combobox', { name: 'Pick' }), {
      target: { value: 'one' },
    });
    expect(set).toEqual([true, 'one']);
  });
});
