// @vitest-environment happy-dom
import { coerceDoc } from '@drawsmith/core';
import { fromMermaid } from '@drawsmith/core/mermaid';
import { DEFAULT_THEME } from '@drawsmith/core/svg';
import { Canvas, EditorRoot, useEditorSession } from '@drawsmith/react/edit';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  colorModeOf,
  ExportButton,
  ExportDialog,
  type ExportFormat,
} from './export';
import { UiLabelsProvider } from './labels';
import { DOC, Kit, seen, store } from './test-kit';

function Probe(): null {
  seen.editor = useEditorSession();
  return null;
}

afterEach(cleanup);

async function open(dialog = <ExportButton />): Promise<HTMLElement> {
  render(<Kit store={store()}>{dialog}</Kit>);
  await waitFor(() => expect(seen.editor?.getScene()).toBeTruthy());
  fireEvent.click(screen.getByRole('button', { name: 'Export' }));
  return screen.getByRole('dialog', { name: 'Export the diagram' });
}

async function textOf(format: string): Promise<string> {
  fireEvent.click(screen.getByRole('radio', { name: format }));
  const box = screen.getByRole('textbox', {
    name: 'Exported text',
  }) as HTMLTextAreaElement;
  await waitFor(() => expect(box.value).not.toBe(''));
  return box.value;
}

/** A format of a host's own that makes a file. */
const PNG: ExportFormat = {
  id: 'png',
  label: 'PNG picture',
  extension: 'png',
  create: () => new Blob(['png'], { type: 'image/png' }),
};

function Host() {
  return (
    <ExportDialog
      open
      onOpenChange={() => {}}
      formats={defaults => [...defaults, PNG]}
    />
  );
}

describe('ExportDialog', () => {
  it('gives the canvas focus when it closes with focus still inside it, as WebKit does', async () => {
    const dialog = (await open()) as HTMLDialogElement;
    const close = screen.getByRole('button', { name: 'Close' });
    close.focus();
    fireEvent.click(close);
    await waitFor(() => expect(dialog.open).toBe(false));
    await waitFor(() =>
      expect(document.activeElement?.tagName.toLowerCase()).toBe('svg')
    );
  });

  it('gives the canvas focus when it closes with focus on nothing, as after a click in Safari', async () => {
    const dialog = (await open()) as HTMLDialogElement;
    // Safari focuses no button a click presses, so nothing had focus.
    (document.activeElement as HTMLElement | null)?.blur();
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    await waitFor(() => expect(dialog.open).toBe(false));
    await waitFor(() =>
      expect(document.activeElement?.tagName.toLowerCase()).toBe('svg')
    );
  });

  it('gives JSON that reads back as the same document', async () => {
    await open();
    const text = await textOf('Drawsmith JSON');
    expect(coerceDoc(JSON.parse(text)).doc).toEqual(DOC);
  });

  it('gives Mermaid that imports back to the same nodes and edges', async () => {
    await open();
    const text = await textOf('Mermaid text');
    const read = fromMermaid(text);
    if (read.status !== 'ok') throw new Error('did not import');
    expect(read.doc.nodes.map(n => [n.id, n.label])).toEqual(
      DOC.nodes.map(n => [n.id, n.label])
    );
    expect(read.doc.edges.map(e => [e.from, e.to])).toEqual(
      DOC.edges.map(e => [e.from, e.to])
    );
    // The bend cannot be said in Mermaid, and the dialog says so.
    expect(screen.getByRole('heading', { name: /leaves out/ })).toBeTruthy();
  });

  it('gives a self-contained SVG of the picture in the theme in force', async () => {
    await open();
    const text = await textOf('SVG picture');
    expect(text.startsWith('<svg')).toBe(true);
    expect(text).toContain('<style>');
    expect(text).toContain('Start');
  });

  it('draws the SVG in the canvas’s own theme, not the theme where the dialog sits', async () => {
    const s = store();
    render(
      <EditorRoot store={s} platform='other'>
        <UiLabelsProvider>
          <Probe />
          <Canvas colors='dark' />
          <ExportButton />
        </UiLabelsProvider>
      </EditorRoot>
    );
    await waitFor(() => expect(seen.editor?.getScene()).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: 'Export' }));
    const text = await textOf('SVG picture');
    expect(text).toContain(DEFAULT_THEME.dark.background);
    expect(text).not.toContain(DEFAULT_THEME.light.background);
  });

  it('downloads and copies', async () => {
    const write = vi.fn(() => Promise.resolve());
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText: write },
      configurable: true,
    });
    const made: Blob[] = [];
    const create = vi.fn((b: Blob) => {
      made.push(b);
      return 'blob:x';
    });
    Object.assign(URL, { createObjectURL: create, revokeObjectURL: () => {} });
    const clicked = vi
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(() => {});
    await open(<ExportButton fileName='plan' />);
    const text = await textOf('Drawsmith JSON');
    fireEvent.click(screen.getByRole('button', { name: 'Download' }));
    expect(clicked).toHaveBeenCalledTimes(1);
    expect(await made[0]?.text()).toBe(text);
    fireEvent.click(screen.getByRole('button', { name: 'Copy' }));
    expect(write).toHaveBeenCalledWith(text);
    await waitFor(() =>
      expect(screen.getAllByText('Copied.').length).toBeGreaterThan(0)
    );
    clicked.mockRestore();
  });

  it('takes a host’s own formats beside the defaults', async () => {
    render(
      <Kit store={store()}>
        <Host />
      </Kit>
    );
    fireEvent.click(screen.getByRole('radio', { name: 'PNG picture' }));
    // A file has no text to show or copy, and can be downloaded.
    const download = screen.getByRole('button', { name: 'Download' });
    await waitFor(() => expect(download.hasAttribute('disabled')).toBe(false));
    expect(
      screen.getByRole('button', { name: 'Copy' }).hasAttribute('disabled')
    ).toBe(true);
  });

  it('closes with its button', async () => {
    const dialog = (await open()) as HTMLDialogElement;
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(dialog.open).toBe(false);
  });
});

describe('colorModeOf', () => {
  it('reads the nearest theme', () => {
    const outer = document.createElement('div');
    outer.className = 'dark';
    const inner = document.createElement('div');
    outer.append(inner);
    expect(colorModeOf(inner)).toBe('dark');
    inner.setAttribute('data-theme', 'light');
    expect(colorModeOf(inner)).toBe('light');
    expect(colorModeOf(null)).toBe('light');
  });
});
