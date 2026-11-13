// @vitest-environment happy-dom
import type { DiagramDoc } from '@drawsmith/core';
import { relabel } from '@drawsmith/core/edit';
import { createTheme } from '@drawsmith/core/svg';
import { type CanvasHandle, useEditorSession } from '@drawsmith/react/edit';
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { createRef, type Ref, useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  Editor,
  type EditorProps,
  NEXT_REGION_ACTION,
  PREVIOUS_REGION_ACTION,
} from './editor';
import type { ColorPickerProps } from './fields';
import { Inspector } from './inspector';
import { DOC, seen } from './test-kit';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function Probe(): null {
  seen.editor = useEditorSession();
  return null;
}

async function setup(props: EditorProps = {}) {
  const view = render(
    <div style={{ width: 1200, height: 800 }}>
      <Editor defaultDoc={DOC} platform='other' {...props}>
        <Probe />
        {props.children}
      </Editor>
    </div>
  );
  await waitFor(() => expect(seen.editor?.getStatus()).toBe('ok'));
  const root = view.container.querySelector(
    '.drawsmith-ui-editor'
  ) as HTMLElement;
  return { ...view, root };
}

function region(root: HTMLElement, name: string): HTMLElement | null {
  return root.querySelector(`[data-drawsmith-region="${name}"]`);
}

function Picker(p: ColorPickerProps) {
  return <span data-testid='picker'>{p.label}</span>;
}

/** A host that keeps the document and passes back what it is told. */
function Host(props: {
  handle: Ref<CanvasHandle>;
  told: DiagramDoc[];
  give(replace: (d: DiagramDoc) => void): void;
}) {
  const [doc, setDoc] = useState<DiagramDoc>(DOC);
  props.give(setDoc);
  return (
    <Editor
      doc={doc}
      ref={props.handle}
      platform='other'
      onChange={next => {
        props.told.push(next);
        setDoc(next);
      }}
    />
  );
}

const REGIONS = ['toolbar', 'palette', 'canvas', 'inspector', 'layers'];

describe('Editor', () => {
  it('lays out every region of the kit around one canvas', async () => {
    const { root } = await setup();
    for (const name of REGIONS) expect(region(root, name)).not.toBeNull();
    expect(screen.getByRole('toolbar', { name: 'Editing tools' })).toBeTruthy();
    expect(screen.getByRole('listbox', { name: 'Shapes' })).toBeTruthy();
    expect(
      screen.getByRole('application', { name: 'Diagram editor' })
    ).toBeTruthy();
    expect(screen.getByRole('region', { name: 'Inspector' })).toBeTruthy();
    expect(screen.getByRole('tree', { name: 'Layers' })).toBeTruthy();
    expect(screen.getByRole('toolbar', { name: 'Zoom' })).toBeTruthy();
    expect(root.querySelector('.drawsmith-ui-minimap')).not.toBeNull();
    for (const name of ['Commands', 'Import', 'Export'])
      expect(screen.getByRole('button', { name })).toBeTruthy();
    expect(
      root.querySelector('dialog.drawsmith-ui-command-palette')
    ).not.toBeNull();
  });

  it('gives its theme to the canvas and its colours to the whole box', async () => {
    const theme = createTheme({
      node: { fontSize: 22 },
      light: { surface: '#fafafa' },
    });
    const { root } = await setup({ theme });
    expect(seen.editor?.theme).toBe(theme);
    const key = root.getAttribute('data-drawsmith-theme');
    expect(key).toMatch(/^[0-9a-f]{16}$/);
    const own = [...root.children].find(c => c.tagName === 'STYLE');
    expect(own?.textContent).toContain(`[data-drawsmith-theme="${key}"]{`);
    expect(own?.textContent).toContain('--drawsmith-surface:#fafafa;');
    expect(JSON.stringify(seen.editor?.getScene())).toContain('"fontSize":22');
  });

  it('leaves out each region given false', async () => {
    const { root } = await setup({
      toolbar: false,
      palette: false,
      inspector: false,
      layers: false,
      minimap: false,
      zoomControls: false,
      contextMenu: false,
      commandPalette: false,
      importButton: false,
      exportButton: false,
    });
    expect(region(root, 'canvas')).not.toBeNull();
    for (const name of ['palette', 'inspector', 'layers'])
      expect(region(root, name)).toBeNull();
    expect(screen.queryByRole('toolbar')).toBeNull();
    expect(screen.queryByRole('listbox')).toBeNull();
    expect(root.querySelector('.drawsmith-ui-minimap')).toBeNull();
    expect(root.querySelector('dialog')).toBeNull();
    // With no side panels there is nothing for their buttons to show.
    expect(screen.queryAllByRole('button')).toEqual([]);
  });

  it('draws a host’s element in place of each region', async () => {
    const mine = (name: string) => <div data-testid={name}>{name}</div>;
    const { root } = await setup({
      toolbar: mine('toolbar'),
      palette: mine('palette'),
      inspector: mine('inspector'),
      layers: mine('layers'),
      minimap: mine('minimap'),
      zoomControls: mine('zoom'),
      contextMenu: mine('menu'),
      commandPalette: mine('commands'),
      importButton: mine('import'),
      exportButton: mine('export'),
    });
    for (const id of [
      'toolbar',
      'palette',
      'inspector',
      'layers',
      'minimap',
      'zoom',
      'menu',
      'commands',
      'import',
      'export',
    ])
      expect(screen.getByTestId(id)).toBeTruthy();
    expect(
      within(region(root, 'palette') as HTMLElement).getByTestId('palette')
    ).toBeTruthy();
    // A replaced command palette brings its own way to open.
    expect(screen.queryByRole('button', { name: 'Commands' })).toBeNull();
    // A host's inspector is still a named region.
    expect(screen.getByRole('region', { name: 'Inspector' })).toBeTruthy();
  });

  it('takes the kit’s own part with the host’s options, and the host’s children', async () => {
    await setup({
      inspector: <Inspector colorPicker={Picker} />,
      children: <p data-testid='child'>mine</p>,
    });
    // With nothing selected the diagram's background has a picker.
    expect(screen.getByTestId('picker').textContent).toBe('Background');
    expect(screen.getByTestId('child')).toBeTruthy();
  });

  it('collapses each side panel from its button and opens it again', async () => {
    const { root } = await setup();
    const shapes = screen.getByRole('button', { name: 'Shapes' });
    const side = screen.getByRole('button', { name: 'Inspector and layers' });
    const start = root.querySelector(
      '.drawsmith-ui-editor-start'
    ) as HTMLElement;
    const end = root.querySelector('.drawsmith-ui-editor-end') as HTMLElement;
    expect(shapes.getAttribute('aria-expanded')).toBe('true');
    expect(shapes.getAttribute('aria-controls')).toBe(start.id);
    fireEvent.click(shapes);
    expect(start.hidden).toBe(true);
    expect(start.hasAttribute('data-collapsed')).toBe(true);
    expect(shapes.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(side);
    expect(end.hidden).toBe(true);
    // Remembered across renders while the editor lives.
    act(() => seen.editor?.store.select(['a']));
    expect(start.hidden).toBe(true);
    fireEvent.click(shapes);
    fireEvent.click(side);
    expect(start.hidden).toBe(false);
    expect(start.hasAttribute('data-collapsed')).toBe(false);
    expect(end.hidden).toBe(false);
  });

  it('moves focus from region to region with F6 and back with Shift+F6', async () => {
    const { root } = await setup();
    const svg = root.querySelector('svg.drawsmith-diagram') as SVGSVGElement;
    const inRegion = () =>
      document.activeElement
        ?.closest('[data-drawsmith-region]')
        ?.getAttribute('data-drawsmith-region');
    act(() => svg.focus());
    const f6 = (shift = false) =>
      fireEvent.keyDown(document.activeElement as Element, {
        key: 'F6',
        code: 'F6',
        shiftKey: shift,
      });
    const order: (string | null | undefined)[] = [];
    for (let i = 0; i < 5; i++) {
      f6();
      order.push(inRegion());
    }
    expect(order).toEqual([
      'inspector',
      'layers',
      'toolbar',
      'palette',
      'canvas',
    ]);
    expect(document.activeElement).toBe(svg);
    f6(true);
    expect(inRegion()).toBe('palette');
    f6(true);
    expect(inRegion()).toBe('toolbar');
    // The toolbar's own tab stop, not the button before it.
    expect(document.activeElement?.closest('[role="toolbar"]')).not.toBeNull();
  });

  it('returns to the canvas on Escape from a panel', async () => {
    const { root } = await setup();
    const tree = screen.getByRole('tree', { name: 'Layers' });
    act(() => tree.focus());
    fireEvent.keyDown(tree, { key: 'Escape' });
    expect(document.activeElement).toBe(
      root.querySelector('svg.drawsmith-diagram')
    );
  });

  it('lets a host bind the region moves to keys of its own', async () => {
    const { root } = await setup({
      bindings: defaults => [
        ...defaults,
        { keys: 'Alt+R', action: { type: 'host', name: NEXT_REGION_ACTION } },
        {
          keys: 'Shift+Alt+R',
          action: { type: 'host', name: PREVIOUS_REGION_ACTION },
        },
      ],
    });
    const svg = root.querySelector('svg.drawsmith-diagram') as SVGSVGElement;
    act(() => svg.focus());
    fireEvent.keyDown(svg, { key: 'F6', code: 'F6' });
    expect(document.activeElement).toBe(svg);
    fireEvent.keyDown(svg, { key: 'r', code: 'KeyR', altKey: true });
    expect(
      document.activeElement?.closest('[data-drawsmith-region="inspector"]')
    ).not.toBeNull();
  });

  it('puts the panels over the canvas in a narrow box, closed until asked for', async () => {
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(
      function (this: HTMLElement) {
        const narrow = this.classList.contains('drawsmith-ui-editor');
        return {
          x: 0,
          y: 0,
          left: 0,
          top: 0,
          width: narrow ? 360 : 0,
          height: narrow ? 640 : 0,
          right: narrow ? 360 : 0,
          bottom: narrow ? 640 : 0,
          toJSON: () => ({}),
        } as DOMRect;
      }
    );
    const { root } = await setup();
    expect(root.hasAttribute('data-narrow')).toBe(true);
    const start = root.querySelector(
      '.drawsmith-ui-editor-start'
    ) as HTMLElement;
    const end = root.querySelector('.drawsmith-ui-editor-end') as HTMLElement;
    expect(start.hidden).toBe(true);
    expect(end.hidden).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Shapes' }));
    expect(start.hidden).toBe(false);
    expect(start.hasAttribute('data-over')).toBe(true);
    // It takes focus, and Escape closes it and goes back to the canvas.
    await waitFor(() =>
      expect(start.contains(document.activeElement)).toBe(true)
    );
    fireEvent.keyDown(document.activeElement as Element, { key: 'Escape' });
    expect(start.hidden).toBe(true);
    expect(document.activeElement).toBe(
      root.querySelector('svg.drawsmith-diagram')
    );
    // One at a time, and a press on the canvas closes it.
    fireEvent.click(screen.getByRole('button', { name: 'Shapes' }));
    fireEvent.click(
      screen.getByRole('button', { name: 'Inspector and layers' })
    );
    expect(start.hidden).toBe(true);
    expect(end.hidden).toBe(false);
    fireEvent.pointerDown(region(root, 'canvas') as HTMLElement);
    expect(end.hidden).toBe(true);
  });

  it('keeps two editors apart', async () => {
    const one = createRef<CanvasHandle>();
    const two = createRef<CanvasHandle>();
    const view = render(
      <>
        <Editor defaultDoc={DOC} platform='other' ref={one} />
        <Editor defaultDoc={DOC} platform='other' ref={two} />
      </>
    );
    await waitFor(() => {
      expect(one.current?.getSession()?.getStatus()).toBe('ok');
      expect(two.current?.getSession()?.getStatus()).toBe('ok');
    });
    const a = one.current?.getSession()?.store;
    const b = two.current?.getSession()?.store;
    expect(a).not.toBe(b);
    act(() => a?.select(['a']));
    act(() => {
      a?.run(relabel, { id: 'a', label: 'Only here' });
    });
    expect(b?.getState().selection).toEqual([]);
    expect(b?.getState().doc.nodes[0]?.label).toBe('Start');
    const [first, second] = [
      ...view.container.querySelectorAll<HTMLElement>('.drawsmith-ui-editor'),
    ] as [HTMLElement, HTMLElement];
    fireEvent.click(within(first).getByRole('button', { name: 'Shapes' }));
    expect(
      (first.querySelector('.drawsmith-ui-editor-start') as HTMLElement).hidden
    ).toBe(true);
    expect(
      (second.querySelector('.drawsmith-ui-editor-start') as HTMLElement).hidden
    ).toBe(false);
    const ids = [...view.container.querySelectorAll('[id]')].map(e => e.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('keeps a document held by the host, both ways', async () => {
    const ref = createRef<CanvasHandle>();
    const told: DiagramDoc[] = [];
    let replace: (d: DiagramDoc) => void = () => {};
    render(
      <Host
        handle={ref}
        told={told}
        give={fn => {
          replace = fn;
        }}
      />
    );
    await waitFor(() =>
      expect(ref.current?.getSession()?.getStatus()).toBe('ok')
    );
    const store = ref.current?.getSession()?.store;
    act(() => {
      store?.run(relabel, { id: 'a', label: 'Begin' });
    });
    expect(told.at(-1)?.nodes[0]?.label).toBe('Begin');
    // Passing back what was reported changes nothing: undo still works.
    expect(store?.getState().canUndo).toBe(true);
    const fresh: DiagramDoc = {
      version: 1,
      nodes: [{ id: 'z', label: 'Fresh', x: 0, y: 0 }],
      edges: [],
    };
    act(() => replace(fresh));
    expect(store?.getState().doc.nodes.map(n => n.id)).toEqual(['z']);
    expect(store?.getState().canUndo).toBe(false);
  });

  it("draws a host's own content inside a node, as the canvas does", async () => {
    const { root } = await setup({
      renderNode: node =>
        node.id === 'a' ? <span data-card='a'>{node.label}</span> : undefined,
      nodeSize: node => (node.id === 'a' ? { w: 180, h: 90 } : undefined),
    });
    await waitFor(() =>
      expect(root.querySelector('[data-card="a"]')?.textContent).toBe('Start')
    );
    expect(root.querySelector('[data-card="b"]')).toBeNull();
    const box = seen.editor?.getGeometry()?.nodes.find(n => n.id === 'a');
    expect([box?.w, box?.h]).toEqual([180, 90]);
  });
});
