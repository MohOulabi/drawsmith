// @vitest-environment happy-dom
import {
  type Command,
  createCommandRegistry,
  type DiagramStore,
  registerCommand,
} from '@drawsmith/core/edit';
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  CommandPalette,
  type CommandPaletteEntry,
  filterEntries,
} from './command-palette';
import { Kit, seen, store } from './test-kit';

afterEach(cleanup);

function entry(label: string, enabled = true): CommandPaletteEntry {
  return { id: label, label, enabled, run: () => {} };
}

describe('filterEntries', () => {
  const list = [
    entry('Bring forward'),
    entry('Group'),
    entry('Ungroup', false),
    entry('Frame selection'),
    entry('Résumé the group'),
    entry('Group again', false),
  ];
  const labels = (q: string) => filterEntries(list, q).map(e => e.label);

  it('keeps the order given, with disabled entries last', () => {
    expect(labels('')).toEqual([
      'Bring forward',
      'Group',
      'Frame selection',
      'Résumé the group',
      'Ungroup',
      'Group again',
    ]);
  });

  it('needs every word, ignoring case and accents', () => {
    expect(labels('RESUME grou')).toEqual(['Résumé the group']);
    expect(labels('the  group')).toEqual(['Résumé the group']);
    expect(labels('zzz')).toEqual([]);
  });

  it('puts labels that start with what was typed first', () => {
    expect(labels('gro')).toEqual([
      'Group',
      'Résumé the group',
      'Group again',
      'Ungroup',
    ]);
  });
});

async function setup(
  palette = <CommandPalette />
): Promise<{ store: DiagramStore; svg: SVGSVGElement }> {
  const s = store();
  const { container } = render(<Kit store={s}>{palette}</Kit>);
  await waitFor(() => expect(seen.editor?.getStatus()).toBe('ok'));
  const svg = container.querySelector('svg.drawsmith-diagram') as SVGSVGElement;
  act(() => svg.focus());
  return { store: s, svg };
}

function openByKey(svg: SVGSVGElement): HTMLInputElement {
  fireEvent.keyDown(svg, { key: 'k', code: 'KeyK', ctrlKey: true });
  return screen.getByRole('combobox') as HTMLInputElement;
}

function options(): string[] {
  return screen
    .getAllByRole('option')
    .map(
      o => o.querySelector('.drawsmith-ui-command-label')?.textContent ?? ''
    );
}

/** What a host's palette was told. */
const changes: boolean[] = [];

/** A host that opens the palette from its own button. */
function Host() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type='button' onClick={() => setOpen(true)}>
        Open
      </button>
      <CommandPalette
        open={open}
        onOpenChange={o => {
          changes.push(o);
          setOpen(o);
        }}
      />
    </>
  );
}

describe('CommandPalette', () => {
  it('opens with Mod+K, filters, and runs the chosen entry with Enter', async () => {
    const { store: s, svg } = await setup();
    expect(screen.queryByRole('combobox')).toBeNull();
    const field = openByKey(svg);
    const dialog = field.closest('dialog') as HTMLDialogElement;
    expect(dialog.open).toBe(true);
    expect(dialog.getAttribute('aria-label')).toBe('Commands');
    expect(document.activeElement).toBe(field);
    expect(field.getAttribute('aria-expanded')).toBe('true');
    // Actions, commands, commands with arguments, tools and zooms.
    const all = options();
    for (const label of [
      'Undo',
      'Select all',
      'Duplicate',
      'Align left edges',
      'Flow from left to right',
      'Curved lines',
      'Connect',
      'Fit',
      'Zoom to 100%',
    ])
      expect(all).toContain(label);
    expect(all).not.toContain('Add node');
    fireEvent.change(field, { target: { value: 'select' } });
    expect(options()[0]).toBe('Select all');
    expect(dialog.querySelector('[role="status"]')?.textContent).toMatch(
      /commands?$/
    );
    fireEvent.keyDown(field, { key: 'Enter' });
    expect([...s.getState().selection].sort()).toEqual(['a', 'b', 'e']);
    expect(dialog.open).toBe(false);
    expect(document.activeElement).toBe(svg);
  });

  it("runs nothing on the Enter that confirms a composition in Safari's order", async () => {
    const { store: s, svg } = await setup();
    const field = openByKey(svg);
    const dialog = field.closest('dialog') as HTMLDialogElement;
    fireEvent.compositionStart(field);
    fireEvent.change(field, { target: { value: 'select' } });
    fireEvent.compositionEnd(field);
    // Safari sends the confirming Enter after compositionend, with key
    // code 229 and isComposing false.
    fireEvent.keyDown(field, { key: 'Enter', keyCode: 229 });
    expect(s.getState().selection).toHaveLength(0);
    expect(dialog.open).toBe(true);
    fireEvent.keyDown(field, { key: 'Enter' });
    expect([...s.getState().selection].sort()).toEqual(['a', 'b', 'e']);
  });

  it('moves with Up and Down, naming the option it is on', async () => {
    const { svg } = await setup();
    const field = openByKey(svg);
    fireEvent.change(field, { target: { value: 'flow from' } });
    const ids = () => field.getAttribute('aria-activedescendant');
    const first = ids();
    const selected = () =>
      screen
        .getAllByRole('option')
        .filter(o => o.getAttribute('aria-selected') === 'true')
        .map(o => o.id);
    expect(selected()).toEqual([first]);
    fireEvent.keyDown(field, { key: 'ArrowDown' });
    expect(ids()).not.toBe(first);
    fireEvent.keyDown(field, { key: 'ArrowUp' });
    expect(ids()).toBe(first);
    // Up from the first wraps to the last.
    fireEvent.keyDown(field, { key: 'ArrowUp' });
    expect(ids()).toBe(screen.getAllByRole('option').at(-1)?.id);
  });

  it('shows disabled entries last, and does nothing with them', async () => {
    const { store: s, svg } = await setup();
    const field = openByKey(svg);
    fireEvent.change(field, { target: { value: 'group' } });
    // Nothing is selected, so Group, Ungroup and Frame selection cannot run.
    const opts = screen.getAllByRole('option');
    expect(opts.every(o => o.getAttribute('aria-disabled') === 'true')).toBe(
      true
    );
    const before = s.getState().doc;
    fireEvent.keyDown(field, { key: 'Enter' });
    expect(s.getState().doc).toBe(before);
    expect((field.closest('dialog') as HTMLDialogElement).open).toBe(true);
    // Enabled entries come before disabled ones.
    fireEvent.change(field, { target: { value: '' } });
    const states = screen
      .getAllByRole('option')
      .map(o => o.getAttribute('aria-disabled') === 'true');
    expect(states.indexOf(true)).toBeGreaterThan(0);
    expect(states.slice(states.indexOf(true)).every(Boolean)).toBe(true);
  });

  it('closes with Escape and gives focus back to the canvas', async () => {
    const { svg } = await setup();
    const field = openByKey(svg);
    const dialog = field.closest('dialog') as HTMLDialogElement;
    fireEvent.keyDown(field, { key: 'Escape' });
    expect(dialog.open).toBe(false);
    expect(screen.queryByRole('combobox')).toBeNull();
    expect(document.activeElement).toBe(svg);
  });

  it('does not open while a label is being typed into', async () => {
    const { store: s, svg } = await setup();
    act(() => s.select(['a']));
    fireEvent.keyDown(svg, { key: 'Enter' });
    await waitFor(() => expect(seen.editor?.getOverlay().field).toBeTruthy());
    let done = true;
    act(() => {
      done =
        seen.editor?.perform({ type: 'host', name: 'commandPalette' }) === true;
    });
    expect(done).toBe(false);
    expect(screen.queryByRole('combobox')).toBeNull();
  });

  it('opens from a host’s own button, and says when it closes', async () => {
    changes.length = 0;
    const { svg } = await setup(<Host />);
    fireEvent.click(screen.getByRole('button', { name: 'Open' }));
    const field = screen.getByRole('combobox');
    fireEvent.keyDown(field, { key: 'Escape' });
    expect(changes).toEqual([false]);
    expect(screen.queryByRole('combobox')).toBeNull();
    expect(document.activeElement).toBe(svg);
  });

  it('lists a host’s command by whether it was registered as needing arguments', async () => {
    const commands = createCommandRegistry();
    const nothing: Command<unknown> = () => ({ ops: [] });
    registerCommand('custom:tidy', nothing, { title: 'Tidy' }, commands);
    registerCommand(
      'custom:shift',
      nothing,
      { title: 'Shift by', takesArgs: true },
      commands
    );
    registerCommand(
      'custom:fold',
      nothing,
      { title: 'Fold', takesArgs: false },
      commands
    );
    const s = store();
    const { container } = render(
      <Kit store={s} commands={commands}>
        <CommandPalette />
      </Kit>
    );
    await waitFor(() => expect(seen.editor?.getStatus()).toBe('ok'));
    const svg = container.querySelector(
      'svg.drawsmith-diagram'
    ) as SVGSVGElement;
    act(() => svg.focus());
    openByKey(svg);
    const listed = options();
    expect(listed).toContain('Tidy');
    expect(listed).toContain('Fold');
    expect(listed).not.toContain('Shift by');
  });

  it('lists tidying, auto layout, the grid, selecting along edges and styles', async () => {
    const { svg } = await setup();
    openByKey(svg);
    const listed = options();
    for (const label of [
      'Tidy up',
      'Tidy up selection',
      'Auto layout',
      'Auto layout selection',
      'Auto layout from top to bottom',
      'Auto layout from bottom to top',
      'Auto layout from left to right',
      'Auto layout from right to left',
      'Show or hide grid',
      'Select connected',
      'Select all connected',
      'Copy style',
      'Paste style',
    ])
      expect(listed).toContain(label);
  });

  it('lays the diagram out in a direction, and shows the grid', async () => {
    const { store: s, svg } = await setup();
    let field = openByKey(svg);
    fireEvent.change(field, { target: { value: 'auto layout left to right' } });
    expect(options()[0]).toBe('Auto layout from left to right');
    fireEvent.keyDown(field, { key: 'Enter' });
    await waitFor(() => expect(s.getState().doc.direction).toBe('LR'));
    expect(seen.editor?.isBusy()).toBe(false);
    act(() => svg.focus());
    field = openByKey(svg);
    fireEvent.change(field, { target: { value: 'grid' } });
    fireEvent.keyDown(field, { key: 'Enter' });
    expect(s.getState().doc.meta?.editor).toEqual({ grid: 'dots' });
  });

  it('aligns nodes whose size layout decides, with the boxes the canvas draws', async () => {
    const { store: s, svg } = await setup();
    act(() => {
      s.apply([{ op: 'update', id: 'b', set: { y: 90 } }]);
      s.select(['a', 'b']);
    });
    await waitFor(() =>
      expect(seen.editor?.getGeometry()?.nodes.find(n => n.id === 'b')?.y).toBe(
        90
      )
    );
    const field = openByKey(svg);
    fireEvent.change(field, { target: { value: 'align top' } });
    expect(options()[0]).toMatch(/^Align top/);
    fireEvent.keyDown(field, { key: 'Enter' });
    const nodes = s.getState().doc.nodes;
    expect(nodes[1]?.y).toBe(nodes[0]?.y);
  });

  it('takes a host’s entries and filters the defaults', async () => {
    const run = vi.fn();
    const { svg } = await setup(
      <CommandPalette
        entries={defaults => [
          ...defaults.filter(e => e.id.startsWith('view:')),
          { id: 'host:hello', label: 'Say hello', run },
        ]}
      />
    );
    const field = openByKey(svg);
    expect(options()).toEqual([
      'Fit',
      'Fit selection',
      'Zoom to 100%',
      'Zoom in',
      'Zoom out',
      'Say hello',
    ]);
    fireEvent.change(field, { target: { value: 'hello' } });
    fireEvent.click(screen.getByRole('option'));
    expect(run).toHaveBeenCalledTimes(1);
  });
});
