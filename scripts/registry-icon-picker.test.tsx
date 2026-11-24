// @vitest-environment happy-dom
/* The registry's icon picker, drawn as a host's copy draws it, inside an
   `EditorRoot`: the sets as choices, the grid of glyphs with only what is
   in sight in the page, the search, the keys both ways of reading, and an
   icon of one's own from a name, from SVG code and from a file. */

import type { DiagramDoc } from '@drawsmith/core';
import { createDiagramStore, type DiagramStore } from '@drawsmith/core/edit';
import {
  combineIcons,
  type IconGlyph,
  type IconSet,
} from '@drawsmith/core/svg';
import { EditorRoot } from '@drawsmith/react/edit';
import {
  act,
  cleanup,
  fireEvent,
  render,
  waitFor,
} from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { IconGrid, IconPicker } from '@/components/editor/icon-picker';
import { DirectionProvider } from '@/components/ui/direction';

afterEach(cleanup);

function glyph(d: string): IconGlyph {
  return { viewBox: [0, 0, 24, 24], paths: [{ d, paint: 'stroke' }] };
}

/** A set of `count` icons named `<prefix>-<n>`, which counts how many of
 *  its glyphs were asked for. */
function numbered(
  prefix: string,
  count: number,
  label?: string
): IconSet & { asked: Set<string> } {
  const names = Array.from({ length: count }, (_, i) => `${prefix}-${i}`);
  const asked = new Set<string>();
  return {
    asked,
    label,
    has: name => names.includes(name),
    get: name => {
      asked.add(name);
      return names.includes(name) ? glyph(`M0 0h${name.length}`) : undefined;
    },
    names: () => names,
  };
}

const BASIC: IconSet = {
  label: 'Basic',
  has: name => ['server', 'database', 'cloud'].includes(name),
  get: name =>
    ['server', 'database', 'cloud'].includes(name)
      ? glyph('M2 2h20')
      : undefined,
  names: () => ['server', 'database', 'cloud'],
};

const DOC: DiagramDoc = {
  version: 1,
  nodes: [{ id: 'a', icon: 'database' }, { id: 'b' }],
  edges: [],
};

function setup(
  icons: IconSet | undefined,
  selection: string[],
  wrap: (children: ReactNode) => ReactNode = children => children
): { store: DiagramStore; root: HTMLElement } {
  const store = createDiagramStore({ doc: DOC });
  store.select(selection);
  const { container } = render(
    wrap(
      <EditorRoot store={store} {...(icons ? { icons } : {})}>
        <IconPicker />
      </EditorRoot>
    )
  );
  return { store, root: container };
}

const all = (root: ParentNode, selector: string): HTMLElement[] => [
  ...root.querySelectorAll<HTMLElement>(selector),
];
const one = (root: ParentNode, selector: string): HTMLElement => {
  const found = root.querySelector<HTMLElement>(selector);
  if (!found) throw new Error(`nothing matches ${selector}`);
  return found;
};
const iconOf = (store: DiagramStore, id: string): string | undefined =>
  store.getState().doc.nodes.find(n => n.id === id)?.icon;

function type(field: HTMLElement, value: string): void {
  fireEvent.change(field, { target: { value } });
}

describe('the icon picker', () => {
  it('offers each set as a choice with its count, then Custom', () => {
    const { root } = setup(
      combineIcons([BASIC, numbered('tile', 12), numbered('none', 0)]),
      ['b']
    );
    expect(all(root, '[data-slot=icon-set]').map(c => c.textContent)).toEqual([
      'Basic3',
      'Set 112',
      'Custom',
    ]);
    // The first set is chosen, and its icons are drawn from their glyphs.
    const options = all(root, '[data-slot=icon-option]');
    expect(options.map(o => o.dataset.icon)).toEqual([
      'server',
      'database',
      'cloud',
    ]);
    for (const option of options) {
      expect(option.getAttribute('aria-label')).toBe(option.dataset.icon);
      expect(option.querySelector('svg path')?.getAttribute('d')).toBe(
        'M2 2h20'
      );
    }
    expect(one(root, '[data-slot=icon-grid]').getAttribute('aria-label')).toBe(
      'Icons'
    );
  });

  it('opens on the set of the icon in use, marks it and names it', () => {
    const { root } = setup(combineIcons([numbered('tile', 12), BASIC]), ['a']);
    expect(
      one(root, '[data-slot=icon-set][data-state=checked]').textContent
    ).toBe('Basic3');
    expect(
      all(root, '[data-slot=icon-option][aria-selected=true]').map(
        o => o.dataset.icon
      )
    ).toEqual(['database']);
    expect(one(root, '[data-slot=icon-name]').textContent).toBe('database');
  });

  it('gives the chosen icon to the selected nodes and takes it off', () => {
    const { store, root } = setup(BASIC, ['a', 'b']);
    expect(one(root, '[data-slot=icon-name]').textContent).toBe('Mixed');
    fireEvent.click(one(root, '[data-icon=cloud]'));
    expect([iconOf(store, 'a'), iconOf(store, 'b')]).toEqual([
      'cloud',
      'cloud',
    ]);
    expect(store.getState().history.undo).toHaveLength(1);
    fireEvent.click(one(root, '[data-action=remove-icon]'));
    expect([iconOf(store, 'a'), iconOf(store, 'b')]).toEqual([
      undefined,
      undefined,
    ]);
    expect(
      (one(root, '[data-action=remove-icon]') as HTMLButtonElement).disabled
    ).toBe(true);
    expect(one(root, '[data-slot=icon-name]').textContent).toBe('No icon');
  });

  it('keeps only the icons in sight in the page, however many there are', () => {
    const many = numbered('tile', 5000, 'Tiles');
    const { root } = setup(many, ['b']);
    expect(one(root, '[data-slot=icon-set]').textContent).toBe('Tiles5,000');
    const drawn = all(root, '[data-slot=icon-option]');
    expect(drawn.length).toBeGreaterThan(20);
    expect(drawn.length).toBeLessThanOrEqual(70);
    expect(many.asked.size).toBeLessThanOrEqual(70);
    expect(drawn[0]?.getAttribute('aria-setsize')).toBe('5000');
    // Scrolled far down, other icons are drawn and still only a few.
    const grid = one(root, '[data-slot=icon-grid]');
    grid.scrollTop = 36 * 400;
    fireEvent.scroll(grid);
    const later = all(root, '[data-slot=icon-option]');
    expect(later.length).toBeLessThanOrEqual(70);
    expect(later.some(o => o.dataset.icon === 'tile-2800')).toBe(true);
    expect(later.some(o => o.dataset.icon === 'tile-0')).toBe(true);
    expect(later.some(o => o.dataset.icon === 'tile-70')).toBe(false);
  });

  it('narrows every set as the search is typed, and says when none is left', () => {
    const { root } = setup(combineIcons([BASIC, numbered('tile', 30)]), ['b']);
    type(one(root, '[data-slot=icon-search]'), 'ILE-2');
    expect(
      all(root, '[data-slot=icon-set-count]').map(c => c.textContent)
    ).toEqual(['0', '11']);
    expect(one(root, '[data-slot=icon-empty]').textContent).toBe(
      'No icon has that name.'
    );
    fireEvent.click(one(root, '[data-slot=icon-set][data-set=set-1]'));
    expect(all(root, '[data-slot=icon-option]')).toHaveLength(11);
    expect(root.querySelector('[role=status]')?.textContent).toBe('11 icons');
    // Enter in the field takes the first icon left.
    fireEvent.keyDown(one(root, '[data-slot=icon-search]'), { key: 'Enter' });
    expect(one(root, '[data-slot=icon-name]').textContent).toBe('tile-2');
  });

  it('moves through the grid by key and chooses with Enter', () => {
    const { store, root } = setup(numbered('tile', 30), ['b']);
    const grid = one(root, '[data-slot=icon-grid]');
    const active = () =>
      root.ownerDocument.getElementById(
        grid.getAttribute('aria-activedescendant') ?? ''
      )?.dataset.icon;
    grid.focus();
    expect(active()).toBe('tile-0');
    fireEvent.keyDown(grid, { key: 'ArrowRight' });
    expect(active()).toBe('tile-1');
    fireEvent.keyDown(grid, { key: 'ArrowDown' });
    expect(active()).toBe('tile-8');
    fireEvent.keyDown(grid, { key: 'End' });
    expect(active()).toBe('tile-13');
    fireEvent.keyDown(grid, { key: 'Home' });
    expect(active()).toBe('tile-7');
    fireEvent.keyDown(grid, { key: 'ArrowLeft' });
    expect(active()).toBe('tile-6');
    fireEvent.keyDown(grid, { key: 'End', ctrlKey: true });
    expect(active()).toBe('tile-29');
    fireEvent.keyDown(grid, { key: 'ArrowDown' });
    expect(active()).toBe('tile-29');
    fireEvent.keyDown(grid, { key: 'Enter' });
    expect(iconOf(store, 'b')).toBe('tile-29');
    // A letter typed over the grid goes to the search field.
    fireEvent.keyDown(grid, { key: '7' });
    expect(
      (one(root, '[data-slot=icon-search]') as HTMLInputElement).value
    ).toBe('7');
    expect(root.ownerDocument.activeElement).toBe(
      one(root, '[data-slot=icon-search]')
    );
  });

  it('mirrors Left and Right where the page reads from the right', () => {
    const chosen: string[] = [];
    const { container } = render(
      <DirectionProvider dir='rtl'>
        <IconGrid
          label='Icons'
          names={['a', 'b', 'c']}
          glyph={() => glyph('M0 0h1')}
          onChoose={name => chosen.push(name)}
        />
      </DirectionProvider>
    );
    const grid = one(container, '[data-slot=icon-grid]');
    grid.focus();
    fireEvent.keyDown(grid, { key: 'ArrowLeft' });
    fireEvent.keyDown(grid, { key: 'ArrowLeft' });
    fireEvent.keyDown(grid, { key: 'ArrowRight' });
    fireEvent.keyDown(grid, { key: ' ' });
    expect(chosen).toEqual(['b']);
  });
});

describe('an icon of one own', () => {
  const MARK =
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><rect x="2" y="2" width="20" height="20" fill="#e11d48"/><circle cx="12" cy="12" r="5" fill="#fde047"/></svg>';

  function custom(icons: IconSet | undefined): {
    store: DiagramStore;
    root: HTMLElement;
    source: HTMLElement;
    use: HTMLButtonElement;
  } {
    const made = setup(icons, ['b']);
    fireEvent.click(one(made.root, '[data-slot=icon-set][data-set=custom]'));
    return {
      ...made,
      source: one(made.root, '[data-slot=icon-source]'),
      use: one(made.root, '[data-action=use-icon]') as HTMLButtonElement,
    };
  }

  it('is all the picker offers when the editor has no set', () => {
    const { root } = setup(undefined, ['b']);
    expect(all(root, '[data-slot=icon-set]').map(c => c.textContent)).toEqual([
      'Custom',
    ]);
    expect(root.querySelector('[data-slot=icon-source]')).not.toBeNull();
  });

  it('takes a name a set has, and says why it cannot take another', () => {
    const { store, root, source, use } = custom(
      combineIcons([BASIC, numbered('acme:tile', 2)])
    );
    expect(use.disabled).toBe(true);
    type(source, 'lucide:home');
    expect(one(root, '[data-slot=icon-problem]').textContent).toBe(
      'The icon set "lucide" is not available in this editor. Icons are never fetched from the internet.'
    );
    expect(source.getAttribute('aria-invalid')).toBe('true');
    expect(use.disabled).toBe(true);
    // A set the editor has, and a name it does not.
    type(source, 'acme:nothing');
    expect(one(root, '[data-slot=icon-problem]').textContent).toBe(
      'No icon set in this editor has an icon named "acme:nothing".'
    );
    type(source, ' cloud ');
    expect(root.querySelector('[data-slot=icon-problem]')).toBeNull();
    expect(
      one(root, '[data-slot=icon-preview]').querySelectorAll('path')
    ).toHaveLength(1);
    fireEvent.click(use);
    expect(iconOf(store, 'b')).toBe('cloud');
    expect(store.getState().doc.icons).toBeUndefined();
  });

  it('reads SVG code, keeps it in the document and draws it in the node colour', async () => {
    const { store, root, source, use } = custom(BASIC);
    type(source, MARK);
    await waitFor(() => expect(use.disabled).toBe(false));
    const preview = one(root, '[data-slot=icon-preview]');
    expect(all(preview, 'path').map(p => p.getAttribute('fill'))).toEqual([
      'currentColor',
      'currentColor',
    ]);
    fireEvent.click(use);
    const [kept] = store.getState().doc.icons ?? [];
    expect(kept?.colors).toBeUndefined();
    expect(kept?.paths.map(p => p.color)).toEqual(['#e11d48', '#fde047']);
    expect(JSON.stringify(kept)).not.toContain('<');
    expect(iconOf(store, 'b')).toBe(`doc:${kept?.id}`);
    expect(store.getState().history.undo).toHaveLength(1);
    expect((source as HTMLTextAreaElement).value).toBe('');
    // It is offered again among the document's own, and the name reads
    // Custom.
    expect(
      all(root, '[data-slot=icon-custom] [data-slot=icon-option]').map(o =>
        o.getAttribute('aria-label')
      )
    ).toEqual(['Custom icon 1']);
    expect(one(root, '[data-slot=icon-name]').textContent).toBe('Custom');
    // The switch draws it in its own colours, still one glyph.
    const keep = one(root, '[data-slot=icon-keep-colours]');
    expect(keep.getAttribute('aria-checked')).toBe('false');
    fireEvent.click(keep);
    expect(store.getState().doc.icons).toHaveLength(1);
    expect(store.getState().doc.icons?.[0]?.colors).toBe('keep');
    expect(keep.getAttribute('aria-checked')).toBe('true');
    expect(
      all(one(root, '[data-slot=icon-preview]'), 'path').map(p =>
        p.getAttribute('fill')
      )
    ).toEqual(['#e11d48', '#fde047']);
  });

  it('keeps its colours from the start when asked before it is used', async () => {
    const { store, root, source, use } = custom(undefined);
    type(source, MARK);
    await waitFor(() => expect(use.disabled).toBe(false));
    fireEvent.click(one(root, '[data-slot=icon-keep-colours]'));
    fireEvent.click(use);
    expect(store.getState().doc.icons?.[0]?.colors).toBe('keep');
  });

  it("refuses SVG that holds more than drawing, in the reader's words", async () => {
    const { root, source, use } = custom(BASIC);
    type(source, '<svg viewBox="0 0 24 24"><script>alert(1)</script></svg>');
    await waitFor(() =>
      expect(root.querySelector('[data-slot=icon-problem]')).not.toBeNull()
    );
    expect(one(root, '[data-slot=icon-problem]').textContent).toBe(
      'This SVG cannot be used because it holds a script.'
    );
    expect(use.disabled).toBe(true);
    type(source, '<p>not an icon</p>');
    await waitFor(() =>
      expect(one(root, '[data-slot=icon-problem]').textContent).toBe(
        'This SVG cannot be used because it is not an <svg> file.'
      )
    );
  });

  it('reads an SVG file chosen from disk into the field', async () => {
    const { store, root, source, use } = custom(BASIC);
    const input = one(root, '[data-slot=icon-file]') as HTMLInputElement;
    expect(input.accept).toContain('.svg');
    const file = new File([MARK], 'mark.svg', { type: 'image/svg+xml' });
    await act(async () => {
      fireEvent.change(input, { target: { files: [file] } });
    });
    await waitFor(() =>
      expect((source as HTMLTextAreaElement).value).toBe(MARK)
    );
    await waitFor(() => expect(use.disabled).toBe(false));
    fireEvent.click(use);
    expect(store.getState().doc.icons).toHaveLength(1);
    // A file too large to be an icon is not read.
    const large = new File(['x'.repeat(1_048_577)], 'large.svg');
    await act(async () => {
      fireEvent.change(input, { target: { files: [large] } });
    });
    expect(one(root, '[data-slot=icon-problem]').textContent).toBe(
      'That file is too large for an icon.'
    );
  });
});
