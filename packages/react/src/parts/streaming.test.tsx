// @vitest-environment happy-dom
import type { DiagramDoc } from '@drawsmith/core';
import { createDiagramStore, type DiagramStore } from '@drawsmith/core/edit';
import { addBinding, DEFAULT_BINDINGS, stepLabel } from '@drawsmith/dom/edit';
import type { StreamState } from '@drawsmith/dom/stream';
import {
  act,
  cleanup,
  fireEvent,
  render,
  waitFor,
} from '@testing-library/react';
import { StrictMode, useRef, useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Canvas } from '../canvas/canvas';
import { type ActionValue, useAction, useStreaming } from '../hooks';
import { EditorRoot, type EditorRootProps } from './root';
import type { StreamingEndInfo } from './stream';

// Text that arrives into an editor through EditorRoot's props, with a real
// canvas and the real writing.

afterEach(cleanup);

const EMPTY: DiagramDoc = { version: 1, nodes: [], edges: [] };
const TEXT = 'flowchart TD\n  A[Start] --> B[Check]\n  B --> C[Pay]\n';

let seen: StreamState | null = null;
let stop: ActionValue | null = null;
function Probe() {
  seen = useStreaming();
  stop = useAction('stopStreaming');
  return null;
}

function names(store: DiagramStore): (string | undefined)[] {
  return store.getState().history.undo.map(s => s.name.command);
}

function Root(props: Omit<EditorRootProps, 'children'> & { canvas?: number }) {
  const { canvas = 1, ...rest } = props;
  return (
    <EditorRoot {...rest}>
      <Probe />
      {Array.from({ length: canvas }, (_, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: a fixed list
        <Canvas key={i} title={`Canvas ${i}`} />
      ))}
    </EditorRoot>
  );
}

describe('text that arrives through EditorRoot', () => {
  it('writes the answer as one step, reports it, and names the step', async () => {
    const store = createDiagramStore({ doc: EMPTY });
    const ends: StreamingEndInfo[] = [];
    const { rerender } = render(
      <Root store={store} streaming onStreamingEnd={(_d, i) => ends.push(i)} />
    );
    expect(seen).toMatchObject({ status: 'loading', streaming: true });
    expect(stop?.enabled).toBe(true);
    rerender(
      <Root
        store={store}
        streaming
        source={TEXT}
        onStreamingEnd={(_d, i) => ends.push(i)}
      />
    );
    await waitFor(() => expect(store.getState().doc.nodes).toHaveLength(3));
    expect(names(store)).toEqual(['stream']);
    const open = store.getState().history.undo[0];
    expect(open && stepLabel(open.name)).toBe('Writing…');
    rerender(
      <Root
        store={store}
        streaming={false}
        onStreamingEnd={(_d, i) => ends.push(i)}
      />
    );
    await waitFor(() => expect(ends).toHaveLength(1));
    expect(ends[0]).toMatchObject({
      ended: 'complete',
      added: { nodes: 3, edges: 2 },
    });
    expect(seen).toMatchObject({ streaming: false, ended: 'complete' });
    expect(stop?.enabled).toBe(false);
    const done = store.getState().history.undo[0];
    expect(done && stepLabel(done.name)).toBe('Wrote 5 elements');
  });

  it('adds a second answer to the first with extend, and puts it beside without', async () => {
    const store = createDiagramStore({ doc: EMPTY });
    const { rerender } = render(<Root store={store} streaming source={TEXT} />);
    await waitFor(() => expect(store.getState().doc.nodes).toHaveLength(3));
    rerender(<Root store={store} streaming={false} />);
    await waitFor(() => expect(seen?.ended).toBe('complete'));
    const more = `${TEXT}  C --> D[Ship]\n`;
    rerender(<Root store={store} streaming extend source={more} />);
    rerender(<Root store={store} streaming={false} extend source={more} />);
    await waitFor(() => expect(seen?.ended).toBe('complete'));
    expect(store.getState().doc.nodes.map(n => n.id)).toEqual([
      'A',
      'B',
      'C',
      'D',
    ]);
    expect(seen?.added).toEqual({ nodes: 1, edges: 1, groups: 0 });
    rerender(<Root store={store} streaming source={TEXT} />);
    rerender(<Root store={store} streaming={false} source={TEXT} />);
    await waitFor(() => expect(store.getState().doc.nodes).toHaveLength(7));
  });

  it('stops by the action: the host hears of it first, and the rest is ignored', async () => {
    const store = createDiagramStore({ doc: EMPTY });
    const order: string[] = [];
    const props = {
      store,
      streaming: true,
      onStopStreaming: () => order.push('stop'),
      onStreamingEnd: (_d: DiagramDoc, i: StreamingEndInfo) =>
        order.push(`end:${i.ended}`),
    };
    const { rerender } = render(
      <Root {...props} source={'flowchart TD\n  A[Start] --> B[Check]\n'} />
    );
    await waitFor(() => expect(store.getState().doc.nodes).toHaveLength(2));
    act(() => {
      stop?.run();
    });
    expect(order).toEqual(['stop', 'end:stopped']);
    expect(seen).toMatchObject({ streaming: false, ended: 'stopped' });
    // A host slow to end its request goes on handing over text.
    rerender(<Root {...props} source={TEXT} />);
    rerender(<Root {...props} streaming={false} source={TEXT} />);
    await new Promise(r => setTimeout(r, 200));
    expect(store.getState().doc.nodes).toHaveLength(2);
    expect(order).toEqual(['stop', 'end:stopped']);
  });

  it('stops by a key bound to stopStreaming, as the action does', async () => {
    const store = createDiagramStore({ doc: EMPTY });
    const order: string[] = [];
    const bindings = addBinding(DEFAULT_BINDINGS, {
      keys: 'Mod+.',
      action: { type: 'stopStreaming' },
    });
    const { container } = render(
      <Root
        store={store}
        streaming
        platform='other'
        bindings={bindings}
        onStopStreaming={() => order.push('stop')}
        onStreamingEnd={(_d, i) => order.push(`end:${i.ended}`)}
        source={'flowchart TD\n  A[Start] --> B[Check]\n'}
      />
    );
    await waitFor(() => expect(store.getState().doc.nodes).toHaveLength(2));
    const svg = container.querySelector(
      'svg.drawsmith-diagram'
    ) as SVGSVGElement;
    act(() => {
      fireEvent.keyDown(svg, { key: '.', code: 'Period', ctrlKey: true });
    });
    expect(order).toEqual(['stop', 'end:stopped']);
    expect(seen).toMatchObject({ streaming: false, ended: 'stopped' });
  });

  it('writes once in strict mode, which mounts the root twice', async () => {
    const store = createDiagramStore({ doc: EMPTY });
    const ends: StreamingEndInfo[] = [];
    render(
      <StrictMode>
        <Root
          store={store}
          streaming
          source={TEXT}
          onStreamingEnd={(_d, i) => ends.push(i)}
        />
      </StrictMode>
    );
    await waitFor(() => expect(store.getState().doc.nodes).toHaveLength(3));
    await new Promise(r => setTimeout(r, 200));
    expect(store.getState().doc.nodes.map(n => n.id)).toEqual(['A', 'B', 'C']);
    expect(names(store)).toEqual(['stream']);
    // The first mount's writing ended with nothing called.
    expect(ends).toEqual([]);
  });

  it('writes nothing when a root mounts again with a finished answer', async () => {
    const store = createDiagramStore({ doc: EMPTY });
    const first = render(<Root store={store} streaming source={TEXT} />);
    await waitFor(() => expect(store.getState().doc.nodes).toHaveLength(3));
    first.rerender(<Root store={store} streaming={false} source={TEXT} />);
    await waitFor(() => expect(store.getState().streaming).toBe(false));
    const before = store.getState().doc;
    first.unmount();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    for (const strict of [false, true]) {
      const page = <Root store={store} streaming={false} source={TEXT} />;
      const again = render(strict ? <StrictMode>{page}</StrictMode> : page);
      await new Promise(r => setTimeout(r, 100));
      expect(store.getState().doc).toBe(before);
      again.unmount();
    }
    expect(names(store)).toEqual(['stream']);
    warn.mockRestore();
  });

  it('waits for a canvas, and writes through the first of two', async () => {
    const store = createDiagramStore({ doc: EMPTY });
    const { rerender } = render(
      <Root store={store} streaming source={TEXT} canvas={0} />
    );
    await new Promise(r => setTimeout(r, 100));
    expect(seen?.status).toBe('loading');
    expect(store.getState().doc.nodes).toHaveLength(0);
    rerender(<Root store={store} streaming source={TEXT} canvas={2} />);
    await waitFor(() => expect(store.getState().doc.nodes).toHaveLength(3));
    expect(names(store)).toEqual(['stream']);
  });
});

/** A host that keeps the document and passes it back, `every` changes
 *  late, copied through JSON when `copy` is set. */
function Host(props: {
  store: DiagramStore;
  every: number;
  copy: boolean;
  give?: (set: (d: DiagramDoc) => void) => void;
}) {
  const [doc, setDoc] = useState<DiagramDoc>(props.store.getState().doc);
  const [, setCount] = useState(0);
  props.give?.(setDoc);
  const changes = useRef(0);
  return (
    <EditorRoot
      store={props.store}
      doc={doc}
      onChange={d => {
        changes.current++;
        if (changes.current % props.every !== 0) return;
        setDoc(props.copy ? (JSON.parse(JSON.stringify(d)) as DiagramDoc) : d);
        setCount(c => c + 1);
      }}
    >
      {null}
    </EditorRoot>
  );
}

describe('a controlled document while batches arrive', () => {
  for (const [name, every, copy] of [
    ['passes each back as it is', 1, false],
    ['copies each before passing it back', 1, true],
    ['renders every tenth change', 10, true],
  ] as const)
    it(`loads nothing from a host that ${name}`, async () => {
      const store = createDiagramStore({ doc: EMPTY });
      render(<Host store={store} every={every} copy={copy} />);
      // Three batches between two renders: a host that passes back one of
      // them passes back a document the store has moved past.
      for (let i = 0; i < 201; i += 3)
        act(() => {
          for (let k = i; k < Math.min(i + 3, 200); k++)
            store.apply([{ op: 'add', node: { id: `n${k}`, label: `N${k}` } }]);
        });
      await new Promise(r => setTimeout(r, 20));
      expect(store.getState().doc.nodes).toHaveLength(200);
      expect(store.getState().history.undo.length).toBeGreaterThan(90);
    });

  it('loads a revert to a document reported before the last one taken', async () => {
    const store = createDiagramStore({ doc: EMPTY });
    let set: ((d: DiagramDoc) => void) | null = null;
    render(<Host store={store} every={1} copy={false} give={s => (set = s)} />);
    act(() => {
      store.apply([{ op: 'add', node: { id: 'a', label: 'A' } }]);
    });
    const saved = store.getState().doc;
    act(() => {
      store.apply([{ op: 'add', node: { id: 'b', label: 'B' } }]);
    });
    await new Promise(r => setTimeout(r, 0));
    act(() => set?.(saved));
    expect(store.getState().doc.nodes.map(n => n.id)).toEqual(['a']);
    expect(store.getState().history.undo).toHaveLength(0);
  });
});
