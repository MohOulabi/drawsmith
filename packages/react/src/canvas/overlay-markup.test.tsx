// @vitest-environment happy-dom
/* The markup of the overlay as the canvas draws it with nothing changed:
   one overlay holding something of everything, held to a stored copy, so
   a change to what a page's CSS can reach shows as a change here. */

import type { Overlay } from '@drawsmith/dom/edit';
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

function markup(overlay: Overlay): string {
  const { container } = render(
    <svg aria-hidden='true'>
      <OverlayLayer overlay={overlay} />
    </svg>
  );
  // One element a line, so a change reads as lines.
  return container.innerHTML.replace(/></g, '>\n<');
}

describe('the overlay drawn with nothing changed', () => {
  it('writes the markup a page styles', async () => {
    await expect(markup(EVERYTHING)).toMatchFileSnapshot(
      './__snapshots__/overlay-everything.svg'
    );
  });

  it('writes a refused connection so', async () => {
    await expect(markup(REFUSED)).toMatchFileSnapshot(
      './__snapshots__/overlay-refused.svg'
    );
  });
});
