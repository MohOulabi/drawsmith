// @vitest-environment happy-dom
/* The overlay drawn with no framework writes the markup the canvas
   writes, for the same overlay, so a page styles both alike. */

import type { Overlay } from '@drawsmith/dom/edit';
import { drawOverlays } from '@drawsmith/dom/overlay/draw';
import { cleanup, render } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { OverlayLayer } from './overlay';
import { EVERYTHING, REFUSED } from './test-overlay';

afterEach(cleanup);

// The ring of a long press is drawn still, as for reduced motion.
beforeAll(() => {
  window.matchMedia = (() => ({
    matches: true,
  })) as unknown as Window['matchMedia'];
});

function withReact(overlay: Overlay): string {
  const { container } = render(
    <svg aria-hidden='true'>
      <OverlayLayer overlay={overlay} />
    </svg>
  );
  return (container.firstElementChild as Element).innerHTML;
}

function withoutFramework(overlay: Overlay): string {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  document.body.append(svg);
  const stop = drawOverlays(
    { getOverlay: () => overlay, subscribe: () => () => {} },
    svg
  );
  const markup = svg.innerHTML;
  stop();
  svg.remove();
  return markup;
}

describe('the overlay drawn with no framework', () => {
  it('writes the markup the canvas writes', () => {
    expect(withoutFramework(EVERYTHING)).toBe(withReact(EVERYTHING));
  });

  it('writes a refused connection as the canvas does', () => {
    expect(withoutFramework(REFUSED)).toBe(withReact(REFUSED));
  });

  it('writes a touch and a pointed handle as the canvas does', () => {
    const overlay: Overlay = {
      ...EVERYTHING,
      touch: true,
      pointed: { target: { kind: 'rotate', id: 'a' }, pressed: true },
    };
    expect(withoutFramework(overlay)).toBe(withReact(overlay));
  });
});
