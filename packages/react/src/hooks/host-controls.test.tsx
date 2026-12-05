// @vitest-environment happy-dom

import type { DiagramStore } from '@drawsmith/core/edit';
import type { ElementListItem } from '@drawsmith/dom/edit';
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from '@testing-library/react';
import { useRef } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { EditorRoot } from '../parts';
import {
  MIXED,
  useCommand,
  useDiagramStore,
  useElementList,
  useHistory,
  useNode,
  useStyle,
  useUndoStep,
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

/* A stroke width slider a host writes itself: a drag along it, or a run of
   arrow keys on it, sets the width many times and is one undo step. */
function WidthSlider() {
  const { values, setStyle } = useStyle();
  const step = useUndoStep();
  // Whether the next arrow key goes on a run: a press or leaving the
  // slider ends one.
  const keys = useRef(false);
  const dragging = useRef(false);
  const width =
    'strokeWidth' in values && typeof values.strokeWidth === 'number'
      ? values.strokeWidth
      : 1;
  const set = (value: number, continued: boolean) =>
    step(continued, options => setStyle({ strokeWidth: value }, options));
  return (
    <div
      role='slider'
      tabIndex={0}
      aria-label='Stroke width'
      aria-valuemin={1}
      aria-valuemax={10}
      aria-valuenow={width}
      onPointerDown={e => {
        dragging.current = true;
        keys.current = false;
        set(e.clientX, false);
      }}
      onPointerMove={e => {
        if (dragging.current) set(e.clientX, true);
      }}
      onPointerUp={() => {
        dragging.current = false;
      }}
      onKeyDown={e => {
        const by = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
        if (!by) return;
        set(width + by, keys.current);
        keys.current = true;
      }}
      onBlur={() => {
        keys.current = false;
      }}
    />
  );
}

function Width() {
  const { undoCount } = useHistory();
  const node = useNode('a');
  return (
    <p>
      width {String(node?.style?.strokeWidth ?? 'none')}, steps {undoCount}
    </p>
  );
}

function Slider() {
  return (
    <EditorRoot defaultDoc={doc({ nodes: [{ id: 'a', label: 'Alpha' }] })}>
      <SelectA />
      <WidthSlider />
      <Width />
      <UndoButtons />
    </EditorRoot>
  );
}

function SelectA() {
  const store = useDiagramStore();
  return (
    <button type='button' onClick={() => store.select(['a'])}>
      Select Alpha
    </button>
  );
}

/** Keeps the root's store where a test can reach it. */
const kept: { store?: DiagramStore } = {};
function Keep() {
  kept.store = useDiagramStore();
  return null;
}

describe('a slider built from the hooks', () => {
  const said = () => screen.getByText(/^width/).textContent;

  it('makes a whole drag one undo step', () => {
    render(<Slider />);
    click('Select Alpha');
    const slider = screen.getByRole('slider');
    fireEvent.pointerDown(slider, { clientX: 2 });
    for (const x of [3, 4, 5, 6]) fireEvent.pointerMove(slider, { clientX: x });
    fireEvent.pointerUp(slider, { clientX: 6 });
    expect(said()).toBe('width 6, steps 1');
    // A second drag is a step of its own.
    fireEvent.pointerDown(slider, { clientX: 8 });
    fireEvent.pointerMove(slider, { clientX: 9 });
    fireEvent.pointerUp(slider, { clientX: 9 });
    expect(said()).toBe('width 9, steps 2');
    click('Undo');
    expect(said()).toBe('width 6, steps 1');
    click('Undo');
    expect(said()).toBe('width none, steps 0');
  });

  it('makes a run of arrow keys one undo step', () => {
    render(<Slider />);
    click('Select Alpha');
    const slider = screen.getByRole('slider');
    for (let i = 0; i < 4; i++)
      fireEvent.keyDown(slider, { key: 'ArrowRight' });
    expect(said()).toBe('width 5, steps 1');
    // Leaving the slider ends the run; the next key starts another step.
    fireEvent.blur(slider);
    fireEvent.keyDown(slider, { key: 'ArrowLeft' });
    expect(said()).toBe('width 4, steps 2');
    click('Undo');
    click('Undo');
    expect(said()).toBe('width none, steps 0');
  });

  it('keeps a drag one step while text arrives into the document', () => {
    render(
      <EditorRoot defaultDoc={doc({ nodes: [{ id: 'a', label: 'Alpha' }] })}>
        <Keep />
        <SelectA />
        <WidthSlider />
        <Width />
        <UndoButtons />
      </EditorRoot>
    );
    const store = kept.store as DiagramStore;
    click('Select Alpha');
    const writing = store.stream();
    writing.apply([{ op: 'add', node: { id: 'w0', label: 'Arriving' } }]);
    const slider = screen.getByRole('slider');
    fireEvent.pointerDown(slider, { clientX: 2 });
    for (const x of [3, 4, 5, 6]) {
      act(() => {
        writing.apply([{ op: 'add', node: { id: `w${x}`, label: 'More' } }]);
      });
      fireEvent.pointerMove(slider, { clientX: x });
    }
    fireEvent.pointerUp(slider, { clientX: 6 });
    // The writing is open: the person's one step is all that can be undone.
    expect(said()).toBe('width 6, steps 1');
    click('Undo');
    expect(said()).toBe('width none, steps 0');
    expect(store.getState().doc.nodes).toHaveLength(6);
  });

  it('makes a step of its own when something else changed in between', () => {
    render(<Slider />);
    click('Select Alpha');
    const slider = screen.getByRole('slider');
    fireEvent.keyDown(slider, { key: 'ArrowRight' });
    fireEvent.keyDown(slider, { key: 'ArrowRight' });
    // Undoing in the middle of a run: the next key may not join a step
    // that is gone.
    click('Undo');
    expect(said()).toBe('width none, steps 0');
    fireEvent.keyDown(slider, { key: 'ArrowRight' });
    expect(said()).toBe('width 2, steps 1');
  });
});
