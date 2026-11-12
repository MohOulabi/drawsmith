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
import { ImportButton, readImport } from './import';
import { DOC, Kit, seen, store } from './test-kit';

afterEach(cleanup);

describe('readImport', () => {
  it('recognises Mermaid, even inside a reply', async () => {
    const r = await readImport(
      'Here it is:\n```mermaid\nflowchart LR\n  a --> b --> c\n```\n'
    );
    expect(r).toMatchObject({
      status: 'ok',
      source: 'mermaid',
      kind: 'flowchart',
    });
    if (r.status === 'ok') {
      expect(r.doc.nodes).toHaveLength(3);
      expect(r.doc.edges).toHaveLength(2);
    }
  });

  it('recognises Drawsmith JSON and says what it repaired', async () => {
    const r = await readImport(
      JSON.stringify({
        ...DOC,
        kind: 'flowchart',
        nodes: [...DOC.nodes, { id: 7 }],
      })
    );
    expect(r).toMatchObject({
      status: 'ok',
      source: 'json',
      kind: 'flowchart',
    });
    if (r.status === 'ok') expect(r.warnings.length).toBeGreaterThan(0);
  });

  it('names a Mermaid type that cannot be drawn, and never throws', async () => {
    expect(await readImport('gantt\n  title Plan')).toEqual({
      status: 'unsupported',
      keyword: 'gantt',
    });
    expect(await readImport('{ "nodes": [')).toEqual({ status: 'invalid' });
    expect(await readImport('just some words')).toEqual({ status: 'empty' });
    expect(await readImport('{}')).toEqual({ status: 'empty' });
    expect(await readImport('x'.repeat(3 * 1024 * 1024))).toEqual({
      status: 'too-large',
    });
  });
});

async function open() {
  const s = store();
  render(
    <Kit store={s}>
      <ImportButton />
    </Kit>
  );
  await waitFor(() => expect(seen.editor?.getStatus()).toBe('ready'));
  fireEvent.click(screen.getByRole('button', { name: 'Import' }));
  const dialog = screen.getByRole('dialog', {
    name: 'Import a diagram',
  }) as HTMLDialogElement;
  const field = screen.getByRole('textbox', {
    name: 'Mermaid text or Drawsmith JSON',
  });
  return { store: s, dialog, field };
}

describe('ImportDialog', () => {
  it('says what it found, then adds it beside the diagram as one undo step', async () => {
    const { store: s, dialog, field } = await open();
    const before = JSON.stringify(s.getState().doc);
    const beside = screen.getByRole('button', { name: 'Add beside it' });
    expect(beside.hasAttribute('disabled')).toBe(true);
    fireEvent.change(field, {
      target: { value: 'flowchart TD\n  p[One] --> q[Two]' },
    });
    await screen.findByText('Mermaid, flowchart: 2 nodes and 1 edge.');
    expect(beside.hasAttribute('disabled')).toBe(false);
    await act(async () => {
      fireEvent.click(beside);
    });
    await waitFor(() => expect(dialog.open).toBe(false));
    const added = s
      .getState()
      .doc.nodes.filter(n => n.id === 'p' || n.id === 'q');
    expect(added).toHaveLength(2);
    // Clear of the diagram, which ends at 240 plus its width.
    for (const n of added) expect(n.x).toBeGreaterThan(240);
    act(() => {
      s.undo();
    });
    expect(JSON.stringify(s.getState().doc)).toBe(before);
  });

  it('replaces the diagram', async () => {
    const { store: s, field } = await open();
    fireEvent.change(field, {
      target: {
        value: JSON.stringify({
          version: 1,
          nodes: [{ id: 'z', x: 0, y: 0 }],
          edges: [],
        }),
      },
    });
    await screen.findByText('Drawsmith JSON, diagram: 1 node and 0 edges.');
    await act(async () => {
      fireEvent.click(
        screen.getByRole('button', { name: 'Replace the diagram' })
      );
    });
    await waitFor(() =>
      expect(s.getState().doc.nodes.map(n => n.id)).toEqual(['z'])
    );
    expect(s.getState().doc.edges).toEqual([]);
  });

  it('names a type it cannot draw, and offers nothing', async () => {
    await open();
    const field = screen.getByRole('textbox', {
      name: 'Mermaid text or Drawsmith JSON',
    });
    fireEvent.change(field, {
      target: { value: 'pie title Pets\n "Dogs": 3' },
    });
    await screen.findByText(
      'This is a Mermaid pie diagram, which cannot be drawn yet.'
    );
    expect(
      screen
        .getByRole('button', { name: 'Replace the diagram' })
        .hasAttribute('disabled')
    ).toBe(true);
  });

  it('reads a chosen file', async () => {
    await open();
    const input = document.querySelector(
      'input[type="file"]'
    ) as HTMLInputElement;
    const file = new File(['sequenceDiagram\n  A->>B: Hi'], 'chat.mmd', {
      type: 'text/plain',
    });
    Object.defineProperty(input, 'files', {
      value: [file],
      configurable: true,
    });
    fireEvent.change(input);
    await screen.findByText('Mermaid, sequence diagram: 2 nodes and 1 edge.');
  });
});
