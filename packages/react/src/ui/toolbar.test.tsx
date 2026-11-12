// @vitest-environment happy-dom
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { Kit, seen, store } from './test-kit';
import { Toolbar } from './toolbar';

afterEach(cleanup);

function names(toolbar: HTMLElement): string[] {
  return [...toolbar.querySelectorAll('button')].map(
    b => b.getAttribute('aria-label') ?? b.textContent ?? ''
  );
}

describe('Toolbar', () => {
  it('shows the tools, undo and redo, and commands on the selection', () => {
    render(
      <Kit store={store()} canvas={false}>
        <Toolbar />
      </Kit>
    );
    const bar = screen.getByRole('toolbar', { name: 'Editing tools' });
    expect(names(bar)).toEqual([
      'Select',
      'Connect',
      'Undo',
      'Redo',
      'Delete',
      'Duplicate',
      'Group',
      'Frame selection',
      'Bring forward',
      'Send backward',
      'Lock',
      'Tidy up',
    ]);
    expect(
      screen.getAllByRole('group').map(g => g.getAttribute('aria-label'))
    ).toEqual(['Tools', 'History', 'Arrange']);
  });

  it('tidies up the diagram, or the selection, and is busy meanwhile', async () => {
    const s = store();
    render(
      <Kit store={s}>
        <Toolbar />
      </Kit>
    );
    await waitFor(() => expect(seen.editor?.getStatus()).toBe('ready'));
    const tidy = () => screen.getByRole('button', { name: /^Tidy up/ });
    await waitFor(() =>
      expect(tidy().getAttribute('aria-disabled')).toBeNull()
    );
    act(() => s.select(['a', 'b']));
    expect(tidy().getAttribute('aria-label')).toBe('Tidy up selection');
    act(() => s.clearSelection());
    expect(tidy().getAttribute('aria-label')).toBe('Tidy up');
    const before = JSON.stringify(s.getState().doc.nodes);
    fireEvent.click(tidy());
    expect(tidy().getAttribute('aria-busy')).toBe('true');
    expect(tidy().hasAttribute('data-busy')).toBe(true);
    expect(tidy().getAttribute('aria-disabled')).toBe('true');
    await waitFor(() => expect(tidy().getAttribute('aria-busy')).toBeNull());
    expect(JSON.stringify(s.getState().doc.nodes)).not.toBe(before);
    act(() => {
      s.undo();
    });
    expect(JSON.stringify(s.getState().doc.nodes)).toBe(before);
  });

  it('is one tab stop, moved along by the arrow keys, Home and End', () => {
    render(
      <Kit store={store()} canvas={false}>
        <Toolbar />
      </Kit>
    );
    const bar = screen.getByRole('toolbar');
    const buttons = [...bar.querySelectorAll('button')];
    const stops = () => buttons.filter(b => b.tabIndex === 0);
    expect(stops()).toEqual([buttons[0]]);
    act(() => buttons[0]?.focus());
    fireEvent.keyDown(document.activeElement as Element, { key: 'ArrowRight' });
    expect(document.activeElement).toBe(buttons[1]);
    expect(stops()).toEqual([buttons[1]]);
    fireEvent.keyDown(document.activeElement as Element, { key: 'End' });
    expect(document.activeElement).toBe(buttons.at(-1));
    fireEvent.keyDown(document.activeElement as Element, { key: 'ArrowRight' });
    expect(document.activeElement).toBe(buttons[0]);
    fireEvent.keyDown(document.activeElement as Element, { key: 'ArrowLeft' });
    expect(document.activeElement).toBe(buttons.at(-1));
    fireEvent.keyDown(document.activeElement as Element, { key: 'Home' });
    expect(document.activeElement).toBe(buttons[0]);
    // Disabled buttons are stops too, so they can be found.
    expect(buttons[2]?.getAttribute('aria-disabled')).toBe('true');
  });

  it('mirrors the arrow keys right to left', () => {
    render(
      <div dir='rtl'>
        <Kit store={store()} canvas={false}>
          <Toolbar />
        </Kit>
      </div>
    );
    const buttons = [...screen.getByRole('toolbar').querySelectorAll('button')];
    act(() => buttons[0]?.focus());
    fireEvent.keyDown(buttons[0] as Element, { key: 'ArrowLeft' });
    expect(document.activeElement).toBe(buttons[1]);
    fireEvent.keyDown(buttons[1] as Element, { key: 'ArrowRight' });
    expect(document.activeElement).toBe(buttons[0]);
  });

  it('binds a button to its command: enabled state, shortcut and run', () => {
    const s = store();
    render(
      <Kit store={s} canvas={false}>
        <Toolbar>
          <Toolbar.Button command='duplicate' />
          <Toolbar.Undo />
        </Toolbar>
      </Kit>
    );
    const duplicate = screen.getByRole('button', { name: 'Duplicate' });
    const undo = screen.getByRole('button', { name: 'Undo' });
    expect(duplicate.getAttribute('aria-disabled')).toBe('true');
    expect(duplicate.hasAttribute('data-disabled')).toBe(true);
    expect(duplicate.getAttribute('aria-keyshortcuts')).toBe('Control+D');
    expect(undo.getAttribute('aria-keyshortcuts')).toBe('Control+Z');
    // A disabled button does nothing.
    fireEvent.click(duplicate);
    expect(s.getState().doc.nodes).toHaveLength(2);

    act(() => s.select(['a']));
    expect(duplicate.hasAttribute('aria-disabled')).toBe(false);
    expect(duplicate.hasAttribute('data-disabled')).toBe(false);
    fireEvent.click(duplicate);
    expect(s.getState().doc.nodes).toHaveLength(3);
    expect(undo.hasAttribute('aria-disabled')).toBe(false);
    fireEvent.click(undo);
    expect(s.getState().doc.nodes).toHaveLength(2);
  });

  it('presses the tool in force, and reads lock as what it would do', async () => {
    const s = store();
    render(
      <Kit store={s}>
        <Toolbar>
          <Toolbar.Tool name='select' />
          <Toolbar.Tool name='connect' />
          <Toolbar.Button command='setLocked' />
        </Toolbar>
      </Kit>
    );
    await waitFor(() => expect(seen.editor).not.toBeNull());
    const connect = screen.getByRole('button', { name: 'Connect' });
    expect(connect.getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(connect);
    expect(seen.editor?.getTool()).toBe('connect');
    expect(connect.getAttribute('aria-pressed')).toBe('true');
    expect(connect.hasAttribute('data-active')).toBe(true);
    fireEvent.click(connect);
    expect(seen.editor?.getTool()).toBe('select');

    act(() => s.select(['a']));
    fireEvent.click(screen.getByRole('button', { name: 'Lock' }));
    expect(s.getState().doc.nodes[0]?.locked).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Unlock' }));
    expect(s.getState().doc.nodes[0]?.locked).toBeUndefined();
  });

  it('keeps a host’s own elements and classes', () => {
    const clicks: string[] = [];
    render(
      <Kit store={store()} canvas={false}>
        <Toolbar className={s => `bar-${s.orientation}`}>
          <Toolbar.Item label='Share' onClick={() => clicks.push('share')} />
          <span data-testid='own'>host</span>
          <Toolbar.Button
            command='duplicate'
            className={s => (s.disabled ? 'off' : 'on')}
            icon={<b>D</b>}
          />
        </Toolbar>
      </Kit>
    );
    const bar = screen.getByRole('toolbar');
    expect(bar.className).toBe('ds-ui-toolbar bar-horizontal');
    expect(screen.getByTestId('own').parentElement).toBe(bar);
    fireEvent.click(screen.getByRole('button', { name: 'Share' }));
    expect(clicks).toEqual(['share']);
    const duplicate = screen.getByRole('button', { name: 'Duplicate' });
    expect(duplicate.className).toBe('ds-ui-button off');
    expect(duplicate.querySelector('b')?.textContent).toBe('D');
  });
});
