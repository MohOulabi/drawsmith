// @vitest-environment happy-dom

import type { DiagramDoc } from '@drawsmith/core';
import { createDiagramStore } from '@drawsmith/core/edit';
import { createTheme } from '@drawsmith/core/theme';
import { act } from '@testing-library/react';
import type { ReactElement } from 'react';
import { hydrateRoot } from 'react-dom/client';
import { renderToString } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { EditorRoot } from '../parts/root';
import { Canvas } from './canvas';

const DOC: DiagramDoc = {
  version: 1,
  nodes: [
    { id: 'a', label: 'Start' },
    { id: 'b', label: 'Done' },
  ],
  edges: [{ id: 'e', from: 'a', to: 'b' }],
};

afterEach(() => {
  document.body.innerHTML = '';
});

/** Renders `element` on a server, hydrates it, and gives every error and
 *  warning React or the canvas said meanwhile. */
async function hydrated(
  make: () => ReactElement
): Promise<{ said: string[]; container: HTMLElement; html: string }> {
  const html = renderToString(make());
  const container = document.createElement('div');
  container.innerHTML = html;
  document.body.append(container);
  const said: string[] = [];
  const error = vi
    .spyOn(console, 'error')
    .mockImplementation((...a) => said.push(a.map(String).join(' ')));
  const warn = vi
    .spyOn(console, 'warn')
    .mockImplementation((...a) => said.push(a.map(String).join(' ')));
  try {
    await act(async () => {
      hydrateRoot(container, make(), {
        onRecoverableError: e => said.push(String(e)),
      });
    });
    await act(async () => {
      await new Promise(r => setTimeout(r, 50));
    });
  } finally {
    error.mockRestore();
    warn.mockRestore();
  }
  return { said, container, html };
}

describe('a canvas rendered on a server', () => {
  it('is the empty canvas, loading, holding the height it has with none given', () => {
    const html = renderToString(
      <Canvas store={createDiagramStore({ doc: DOC })} />
    );
    expect(html).toContain('data-drawsmith-status="loading"');
    expect(html).not.toContain('data-drawsmith-kind');
    // Its height with none given is a style sheet in its own markup, at no
    // weight, so any height or larger min-height the host gives wins over
    // it and no script changes it. A browser without
    // contain-intrinsic-height gets an empty block of that height instead.
    expect(html).toContain(
      '@supports (contain-intrinsic-height:1px){:where(.drawsmith-canvas){contain:size;contain-intrinsic-height:480px}}'
    );
    expect(html).toContain(
      '@supports not (contain-intrinsic-height:1px){:where(.drawsmith-canvas)::before{content:"";display:block;height:480px}}'
    );
    expect(html).not.toMatch(/style="[^"]*contain/);
    expect(html).not.toContain('<div aria-hidden="true"');
    // Its one style sheet is that; the far view's rules come with the
    // session, in the browser.
    expect(html.match(/<style/g)).toHaveLength(1);
  });

  it('hydrates with no warning, its height left as the markup gave it', async () => {
    const { said, container, html } = await hydrated(() => (
      <Canvas store={createDiagramStore({ doc: DOC })} />
    ));
    expect(said).toEqual([]);
    const svg = container.querySelector('svg.drawsmith-diagram');
    expect(svg?.querySelector('style')?.textContent).toContain(
      'data-drawsmith-far'
    );
    const root = container.querySelector<HTMLElement>('.drawsmith-canvas');
    const served = /class="drawsmith-canvas"[^>]*style="([^"]*)"/.exec(html);
    expect(root?.getAttribute('style')).toBe(served?.[1]);
    expect(
      container.querySelector('.drawsmith-canvas > div[aria-hidden]')
    ).toBeNull();
  });

  it('hydrates in a theme of its own, in the system colours, with no warning', async () => {
    const theme = createTheme({ dark: { palette: { teal: '#eeeeee' } } });
    const { said, html } = await hydrated(() => (
      <Canvas
        store={createDiagramStore({ doc: DOC })}
        colors='system'
        theme={theme}
      />
    ));
    expect(html).toContain('data-drawsmith-theme=');
    expect(said).toEqual([]);
  });

  it('hydrates inside an EditorRoot with no warning', async () => {
    const { said } = await hydrated(() => (
      <EditorRoot defaultDoc={DOC}>
        <Canvas style={{ height: 300 }} />
      </EditorRoot>
    ));
    expect(said).toEqual([]);
  });
});
