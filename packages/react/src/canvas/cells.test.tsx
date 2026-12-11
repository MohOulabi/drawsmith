// @vitest-environment happy-dom
import type { DiagramDoc } from '@drawsmith/core';
import { createDiagramStore } from '@drawsmith/core/edit';
import { act, cleanup, render, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { Canvas } from './canvas';

afterEach(cleanup);

// Typing in a cell of a table on the canvas drawn with React: the same
// session as with no framework, its field a textarea over the cell.

const DOC: DiagramDoc = {
  version: 1,
  kind: 'er',
  nodes: [
    {
      id: 't',
      label: 'Orders',
      x: 0,
      y: 0,
      compartments: [['PK\tid\tbigint', '\temail\ttext']],
    },
  ],
  edges: [],
};

function key(target: Element, key: string): void {
  act(() => {
    target.dispatchEvent(
      new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })
    );
  });
}

describe('a cell on the Canvas', () => {
  it('is typed in a plain field over the cell and written as one step', async () => {
    const store = createDiagramStore({ doc: DOC });
    const { container } = render(<Canvas store={store} />);
    await waitFor(() =>
      expect(
        container.querySelectorAll('[data-drawsmith-kind="node"]').length
      ).toBe(1)
    );
    const svg = container.querySelector('svg') as SVGSVGElement;
    act(() =>
      store.select(['t'], {
        row: { id: 't', compartment: 0, row: 1, column: 1 },
      })
    );
    key(svg, 'F2');
    const field = container.querySelector(
      'textarea.drawsmith-text-field'
    ) as HTMLTextAreaElement;
    expect(field.getAttribute('aria-label')).toBe(
      'Edit cell 2 of row 2 of Orders'
    );
    expect(field.value).toBe('email');
    expect(document.activeElement).toBe(field);
    act(() => {
      field.value = 'mail';
      field.dispatchEvent(new Event('input', { bubbles: true }));
    });
    key(field, 'Enter');
    expect(store.getState().doc.nodes[0]?.compartments).toEqual([
      ['PK\tid\tbigint', '\tmail\ttext'],
    ]);
    expect(store.getState().row).toMatchObject({ id: 't', row: 1 });
    await waitFor(() => expect(container.querySelector('textarea')).toBeNull());
    act(() => store.undo());
    expect(store.getState().doc.nodes[0]?.compartments).toEqual(
      DOC.nodes[0]?.compartments
    );
  });
});
