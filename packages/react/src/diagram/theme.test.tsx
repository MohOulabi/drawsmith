// @vitest-environment happy-dom
import { createTheme } from '@drawsmith/core/theme';
import { cleanup, render, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { Diagram } from './diagram';
import { drawDiagram } from './draw';
import { themeKey } from './input-key';

afterEach(cleanup);

const FLOW = 'flowchart LR\n  a[Start here] --> b[End]';

const LARGE = createTheme({
  node: { fontSize: 30, padding: 14, strokeWidth: 3 },
  light: { palette: { teal: '#123456' } },
});

/** The height layout gave node `a`. */
function heightOf(geometry: { nodes: { id: string; h: number }[] }): number {
  return geometry.nodes.find(n => n.id === 'a')?.h ?? 0;
}

/** The stylesheet among an element's own children. */
function ownStyle(el: Element): string | undefined {
  return (
    [...el.children].find(c => c.tagName === 'STYLE')?.textContent ?? undefined
  );
}

describe('a host theme in the viewer', () => {
  it('measures and draws with the theme it is given', async () => {
    const plain = await drawDiagram({ source: FLOW }, { worker: false });
    const large = await drawDiagram(
      { source: FLOW },
      { worker: false, theme: LARGE }
    );
    if (plain?.status !== 'ok' || large?.status !== 'ok')
      throw new Error('not drawn');
    expect(heightOf(large.geometry)).toBeGreaterThan(heightOf(plain.geometry));
    expect(JSON.stringify(large.scene)).toContain('"strokeWidth":3');
    expect(JSON.stringify(large.scene)).toContain('"fontSize":30');
    expect(large.scene.viewBox.w).toBeGreaterThan(plain.scene.viewBox.w);
  });

  it('gives equal themes the same print and others another', () => {
    const again = createTheme({
      node: { fontSize: 30, padding: 14, strokeWidth: 3 },
      light: { palette: { teal: '#123456' } },
    });
    expect(themeKey(again)).toBe(themeKey(LARGE));
    expect(themeKey(createTheme())).not.toBe(themeKey(LARGE));
  });

  it('scopes the theme colours to its root and draws again for a new theme', async () => {
    const view = render(<Diagram source={FLOW} worker={false} />);
    await waitFor(() =>
      expect(
        view.container.querySelector('[data-drawsmith-kind="node"]')
      ).not.toBeNull()
    );
    const root = view.container.firstElementChild as HTMLElement;
    expect(root.hasAttribute('data-drawsmith-theme')).toBe(false);
    expect(ownStyle(root)).toBeUndefined();
    const fontSize = (): string | null | undefined =>
      root
        .querySelector('[data-drawsmith-kind="node"] text')
        ?.getAttribute('font-size');
    expect(fontSize()).toBe('14.5');

    view.rerender(<Diagram source={FLOW} worker={false} theme={LARGE} />);
    expect(root.getAttribute('data-drawsmith-theme')).toBe(themeKey(LARGE));
    await waitFor(() =>
      expect(ownStyle(root)).toContain(
        `[data-drawsmith-theme="${themeKey(LARGE)}"]{`
      )
    );
    expect(ownStyle(root)).toContain('--drawsmith-teal:#123456;');
    await waitFor(() => expect(fontSize()).toBe('30'));
  });
});
