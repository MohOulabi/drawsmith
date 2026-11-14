// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { EditorRoot } from '../parts';
import {
  type ElementListItem,
  MIXED,
  useCommand,
  useElementList,
  useHistory,
  useStyle,
} from '.';
import { doc } from './test-root';

afterEach(cleanup);

/* Three controls a host would write for itself, built from the public
   hooks and nothing else: the proof that the hooks are enough. */

function FillPicker() {
  const { values, palette, setStyle } = useStyle();
  if (!('fill' in values)) return <p>Nothing to fill</p>;
  const fill = values.fill;
  return (
    <fieldset>
      <legend>
        Fill: {fill === MIXED ? 'mixed' : fill === null ? 'default' : fill}
      </legend>
      {palette.map(key => (
        <button
          key={key}
          type='button'
          aria-pressed={fill === key}
          onClick={() => setStyle({ fill: key })}
        >
          {key}
        </button>
      ))}
      <button type='button' onClick={() => setStyle({ fill: null })}>
        Clear fill
      </button>
    </fieldset>
  );
}

function UndoButtons() {
  const { canUndo, canRedo, undo, redo } = useHistory();
  return (
    <>
      <button type='button' disabled={!canUndo} onClick={undo}>
        Undo
      </button>
      <button type='button' disabled={!canRedo} onClick={redo}>
        Redo
      </button>
    </>
  );
}

function GroupButton() {
  const { label, enabled, run } = useCommand('group');
  return (
    <button type='button' disabled={!enabled} onClick={() => run()}>
      {label}
    </button>
  );
}

function Rows(props: { items: readonly ElementListItem[] }) {
  const list = useElementList();
  return (
    <ul>
      {[...props.items].reverse().map(item => (
        <li key={item.id}>
          <button
            type='button'
            aria-pressed={item.selected}
            onClick={e => list.select(item.id, { toggle: e.shiftKey })}
          >
            {item.name}
          </button>
          <label>
            <input
              type='checkbox'
              checked={!item.hidden}
              onChange={() => list.setHidden(item.id)}
            />
            Show {item.name}
          </label>
          {item.children.length > 0 && <Rows items={item.children} />}
        </li>
      ))}
    </ul>
  );
}

function ElementRows() {
  return <Rows items={useElementList().items} />;
}

const D = doc({
  nodes: [
    { id: 'a', label: 'Alpha', style: { fill: 'teal' } },
    { id: 'b', label: 'Beta', style: { fill: 'rose' } },
    { id: 'c', label: 'Gamma' },
  ],
  edges: [{ id: 'e', from: 'a', to: 'b' }],
});

function App() {
  return (
    <EditorRoot defaultDoc={D}>
      <UndoButtons />
      <GroupButton />
      <FillPicker />
      <ElementRows />
    </EditorRoot>
  );
}

const click = (name: string, shiftKey = false) =>
  fireEvent.click(screen.getByRole('button', { name }), { shiftKey });

describe('host controls built from the hooks alone', () => {
  it('select, colour, group, hide and undo', () => {
    render(<App />);
    const undo = screen.getByRole('button', { name: 'Undo' });
    expect(undo).toHaveProperty('disabled', true);
    expect(screen.getByText('Nothing to fill')).toBeTruthy();

    // Front first, as a panel lists it.
    expect(
      screen.getAllByRole('listitem').map(li => li.firstChild?.textContent)
    ).toEqual(['Gamma', 'Beta', 'Alpha', 'Alpha to Beta']);

    click('Alpha');
    click('Beta', true);
    expect(screen.getByRole('group').textContent).toContain('Fill: mixed');
    click('amber');
    expect(screen.getByRole('group').textContent).toContain('Fill: amber');
    expect(
      screen.getByRole('button', { name: 'amber' }).getAttribute('aria-pressed')
    ).toBe('true');
    expect(undo).toHaveProperty('disabled', false);

    click('Group');
    // The new group is a row holding the two nodes, behind the edge.
    const rows = screen.getAllByRole('listitem');
    expect(rows.map(li => li.firstChild?.textContent)).toEqual([
      'Gamma',
      'Alpha to Beta',
      'g1',
      'Beta',
      'Alpha',
    ]);
    expect(
      screen.getByRole('button', { name: 'g1' }).getAttribute('aria-pressed')
    ).toBe('true');

    fireEvent.click(screen.getByRole('checkbox', { name: 'Show Gamma' }));
    expect(screen.getByRole('checkbox', { name: 'Show Gamma' })).toHaveProperty(
      'checked',
      false
    );

    click('Undo');
    expect(screen.getByRole('checkbox', { name: 'Show Gamma' })).toHaveProperty(
      'checked',
      true
    );
    click('Undo');
    expect(screen.queryByRole('button', { name: 'g1' })).toBeNull();
    click('Undo');
    expect(screen.getByRole('group').textContent).toContain('Fill: mixed');
    expect(undo).toHaveProperty('disabled', true);
    click('Redo');
    expect(screen.getByRole('group').textContent).toContain('Fill: amber');
  });
});
