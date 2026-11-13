// @vitest-environment happy-dom
import type { DiagramDoc } from '@drawsmith/core';
import { DEFAULT_LABELS, type Labels } from '@drawsmith/react/edit';
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { CommandPalette } from './command-palette';
import { ContextMenu } from './context-menu';
import { ExportDialog } from './export';
import { ImportDialog } from './import';
import { Inspector } from './inspector';
import { DEFAULT_UI_LABELS, type UiLabels } from './labels';
import { LayersPanel } from './layers-panel';
import { Minimap } from './minimap';
import { Palette } from './palette';
import { Kit, marked, seen, store } from './test-kit';
import { Toolbar } from './toolbar';
import { ZoomControls } from './zoom-controls';

afterEach(cleanup);

const MARK = '§';

/** Every name and word the kit gives assistive technology: accessible
 *  names, placeholders, and text, leaving out what is hidden from it (the
 *  key names of shortcuts, pictures) and what a field holds (the text
 *  exported or pasted). */
function words(root: HTMLElement): string[] {
  const out: string[] = [];
  for (const el of root.querySelectorAll<HTMLElement>('*')) {
    for (const attr of ['aria-label', 'placeholder', 'title']) {
      const v = el.getAttribute(attr);
      if (v) out.push(v);
    }
    if (el.closest('[aria-hidden="true"], textarea')) continue;
    for (const node of el.childNodes)
      if (node.nodeType === 3 && node.textContent?.trim())
        out.push(node.textContent.trim());
  }
  return out;
}

describe('the kit’s words', () => {
  it('come only from the two dictionaries', async () => {
    const editor: Labels = marked(DEFAULT_LABELS, MARK);
    const ui: UiLabels = marked(DEFAULT_UI_LABELS, MARK);
    const s = store();
    const { container } = render(
      <Kit store={s} labels={editor} ui={ui} canvas>
        <Toolbar />
        <Palette />
        <ZoomControls />
        <ContextMenu />
      </Kit>
    );
    await waitFor(() => expect(seen.editor?.getStatus()).toBe('ok'));
    act(() => s.select(['e']));
    fireEvent.change(screen.getByRole('searchbox'), {
      target: { value: 'nothing at all' },
    });
    act(() => {
      seen.editor?.openContextMenu();
    });
    await screen.findByRole('menu');
    fireEvent.click(
      screen.getByRole('button', { name: MARK, expanded: false })
    );
    const found = words(container);
    expect(found.length).toBeGreaterThan(20);
    const english = found.filter(w => /[A-Za-z]/.test(w));
    expect(english).toEqual([]);
  });

  it('leave no English in the inspector and the layers panel', () => {
    const editor: Labels = marked(DEFAULT_LABELS, MARK);
    const ui: UiLabels = marked(DEFAULT_UI_LABELS, MARK);
    // A document with no Latin letters of its own.
    const doc = {
      version: 1,
      nodes: [
        { id: 'أ', label: 'بداية', group: 'ج', x: 0, y: 0, w: 99, h: 40 },
        { id: 'ب', label: 'نهاية', group: 'ج', x: 200, y: 0, w: 99, h: 40 },
        { id: 'د', label: 'خزن', x: 0, y: 200, w: 99, h: 40 },
      ],
      edges: [{ id: 'هـ', from: 'أ', to: 'ب', label: 'وصل' }],
      groups: [{ id: 'ج', label: 'إطار' }],
    } as DiagramDoc;
    const s = store(doc);
    const { container } = render(
      <Kit store={s} labels={editor} ui={ui} canvas={false}>
        <Inspector />
        <LayersPanel />
      </Kit>
    );
    const found: string[] = [];
    const look = (select: string[]) => {
      act(() => s.select(select));
      found.push(...words(container));
    };
    look([]);
    look(['أ']);
    look(['هـ']);
    look(['ج']);
    look(['أ', 'ب', 'د']);
    fireEvent.doubleClick(screen.getByRole('treeitem', { name: 'خزن' }));
    found.push(...words(container));
    expect(found.length).toBeGreaterThan(60);
    const english = found.filter(w => /[A-Za-z]/.test(w));
    expect([...new Set(english)]).toEqual([]);
  });

  it('come only from the two dictionaries in the palette, minimap and dialogs', async () => {
    const editor: Labels = marked(DEFAULT_LABELS, MARK);
    const ui: UiLabels = marked(DEFAULT_UI_LABELS, MARK);
    const s = store();
    const { container } = render(
      <Kit store={s} labels={editor} ui={ui} canvas>
        <CommandPalette open />
        <Minimap />
        <ExportDialog open onOpenChange={() => {}} />
        <ImportDialog open onOpenChange={() => {}} />
      </Kit>
    );
    await waitFor(() => expect(seen.editor?.getStatus()).toBe('ok'));
    const fields = screen.getAllByRole('textbox');
    const paste = fields.find(f => !f.hasAttribute('readonly'));
    if (!paste) throw new Error('no field to paste into');
    fireEvent.change(paste, { target: { value: 'flowchart LR\n  a --> b' } });
    await waitFor(() =>
      expect(
        container.querySelector('.drawsmith-ui-dialog-summary')?.textContent
      ).toBe(MARK)
    );
    const found = words(container);
    expect(found.length).toBeGreaterThan(40);
    const english = found.filter(w => /[A-Za-z]/.test(w));
    expect(english).toEqual([]);
  });

  it('are English by default', () => {
    render(
      <Kit store={store()} canvas={false}>
        <ZoomControls />
      </Kit>
    );
    expect(screen.getByRole('button', { name: 'Zoom in' })).toBeTruthy();
  });
});
