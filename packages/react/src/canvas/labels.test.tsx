// @vitest-environment happy-dom
import type { DiagramDoc } from '@drawsmith/core';
import { createDiagramStore } from '@drawsmith/core/edit';
import { act, cleanup, render, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import type { ClipboardResult } from '../editor/clipboard';
import { DEFAULT_LABELS, type Labels } from '../editor/labels';
import { useCommands, useLabels, useTool } from '../hooks';
import { EditorRoot } from '../parts';
import { Canvas } from './canvas';

afterEach(cleanup);

const MARK = '§';

/** Every entry of the defaults replaced with a marker: strings and what
 *  functions return start with it. */
function marked(): Labels {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(DEFAULT_LABELS)) {
    if (typeof value === 'string') out[key] = `${MARK}${key}`;
    else if (typeof value === 'function') out[key] = () => `${MARK}${key}`;
    else
      out[key] = Object.fromEntries(
        Object.keys(value as object).map(k => [k, `${MARK}${k}`])
      );
  }
  return out as unknown as Labels;
}

const DOC: DiagramDoc = {
  version: 1,
  nodes: [
    { id: 'a', label: 'Start', x: 0, y: 0 },
    { id: 'b', label: 'End', x: 240, y: 0 },
  ],
  edges: [{ id: 'ab', from: 'a', to: 'b' }],
};

let commandLabels: string[] = [];
let toolLabels: string[] = [];
let shapeLabel = '';

function Lists() {
  commandLabels = useCommands().map(c => c.label);
  toolLabels = useTool().tools.map(t => t.label);
  shapeLabel = useLabels().shape('rect');
  return null;
}

/** A clipboard event with a stand-in for `clipboardData`, which
 *  happy-dom's events do not carry. */
function copy(target: Element): void {
  const items = new Map<string, string>();
  const event = new Event('copy', { bubbles: true, cancelable: true });
  Object.defineProperty(event, 'clipboardData', {
    value: {
      setData: (t: string, v: string) => items.set(t, v),
      getData: (t: string) => items.get(t) ?? '',
    },
  });
  target.dispatchEvent(event);
}

describe('labels', () => {
  it('leaves no default English in what the canvas says once every entry is replaced', async () => {
    const store = createDiagramStore({ doc: DOC });
    const results: ClipboardResult[] = [];
    const { container } = render(
      <EditorRoot store={store} labels={marked()}>
        <Lists />
        <Canvas onClipboard={r => results.push(r)} />
      </EditorRoot>
    );
    await waitFor(() =>
      expect(
        container.querySelectorAll('[data-drawsmith-kind="node"]').length
      ).toBe(2)
    );
    const svg = container.querySelector('svg') as SVGSVGElement;
    const said = () =>
      container.querySelector('[role="status"]')?.textContent ?? '';

    // The canvas's own names.
    expect(svg.getAttribute('aria-label')).toBe(`${MARK}canvas`);
    expect(svg.getAttribute('aria-roledescription')).toBe(`${MARK}canvasRole`);

    // The selection, said.
    act(() => store.select(['a']));
    expect(said()).toBe(`${MARK}selection`);

    // The clipboard's report.
    act(() => copy(svg));
    expect(results.map(r => r.message)).toEqual([`${MARK}clipboard`]);

    // A field over the label: its name, and what is said as it opens and
    // closes.
    act(() => {
      svg.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })
      );
    });
    const field = container.querySelector('textarea') as HTMLTextAreaElement;
    expect(field.getAttribute('aria-label')).toBe(`${MARK}editLabel`);
    expect(said()).toBe(`${MARK}fieldOpened`);
    act(() => {
      field.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })
      );
    });
    expect(said()).toBe(`${MARK}fieldCanceled`);

    // Command titles, tool names and shape names.
    const builtins = Object.keys(DEFAULT_LABELS.commands);
    // With Start selected, the rearmost node, the steps back read as
    // crossing the lines, in the dictionary's words for that.
    const crossing: Record<string, string> = {
      sendBackward: `${MARK}behind`,
      sendToBack: `${MARK}behind`,
    };
    expect(commandLabels.slice(0, builtins.length)).toEqual(
      builtins.map(k => crossing[k] ?? `${MARK}${k}`)
    );
    expect(toolLabels.every(l => l.startsWith(MARK))).toBe(true);
    expect(shapeLabel).toBe(`${MARK}shape`);
  });

  it('takes labels as a prop outside an EditorRoot', async () => {
    const store = createDiagramStore({ doc: DOC });
    const { container } = render(
      <Canvas store={store} labels={{ canvas: 'Plan', canvasRole: 'plan' }} />
    );
    await waitFor(() =>
      expect(
        container.querySelectorAll('[data-drawsmith-kind="node"]').length
      ).toBe(2)
    );
    const svg = container.querySelector('svg');
    expect(svg?.getAttribute('aria-label')).toBe('Plan');
    expect(svg?.getAttribute('aria-roledescription')).toBe('plan');
    act(() => store.select(['a', 'b']));
    expect(container.querySelector('[role="status"]')?.textContent).toBe(
      '2 nodes selected'
    );
  });
});
