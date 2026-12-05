// @vitest-environment happy-dom
/* The sizes the overlay draws handles and points at come from the feel it
   carries, the same record the session finds them by. */

import { DEFAULT_FEEL, EMPTY_OVERLAY, type Overlay } from '@drawsmith/dom/edit';
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { OverlayLayer } from './overlay';

afterEach(cleanup);

function drawn(overlay: Overlay): Element {
  const { container } = render(
    <svg>
      <title>overlay</title>
      <OverlayLayer overlay={overlay} />
    </svg>
  );
  return container;
}

const HANDLES: Overlay = {
  ...EMPTY_OVERLAY,
  zoom: 2,
  handles: [{ handle: 'se', x: 100, y: 50 }],
  rotate: {
    id: 'a',
    x: 120,
    y: 20,
    corner: { x: 100, y: 0 },
    angle: 0,
    cx: 50,
    cy: 25,
  },
  bends: [{ index: 1, middle: false, x: 40, y: 40, set: true }],
  connect: {
    ports: [
      { id: 'a', port: 'right', x: 130, y: 25, active: false, hovered: false },
    ],
    ends: [],
    preview: null,
    head: false,
    target: null,
    refused: null,
    side: null,
    merge: null,
    moved: null,
  } as unknown as Overlay['connect'],
};

describe('sizes drawn from feel', () => {
  it('draws today’s sizes with the default feel', () => {
    const el = drawn(HANDLES);
    expect(
      el.querySelector('[data-drawsmith-handle]')?.getAttribute('width')
    ).toBe('4');
    expect(el.querySelector('[data-drawsmith-rotate]')?.getAttribute('r')).toBe(
      '2.5'
    );
    expect(el.querySelector('[data-drawsmith-bend]')?.getAttribute('r')).toBe(
      '2.5'
    );
    expect(el.querySelector('[data-drawsmith-port]')?.getAttribute('r')).toBe(
      '2'
    );
  });

  it('draws each at the size its feel gives', () => {
    const feel = {
      ...DEFAULT_FEEL,
      resize: { ...DEFAULT_FEEL.resize, size: 20 },
      rotate: { ...DEFAULT_FEEL.rotate, size: 16 },
      bend: { ...DEFAULT_FEEL.bend, size: 12 },
      connect: { ...DEFAULT_FEEL.connect, size: 24 },
    };
    const el = drawn({ ...HANDLES, feel });
    expect(
      el.querySelector('[data-drawsmith-handle]')?.getAttribute('width')
    ).toBe('10');
    expect(el.querySelector('[data-drawsmith-rotate]')?.getAttribute('r')).toBe(
      '4'
    );
    expect(el.querySelector('[data-drawsmith-bend]')?.getAttribute('r')).toBe(
      '3'
    );
    expect(el.querySelector('[data-drawsmith-port]')?.getAttribute('r')).toBe(
      '6'
    );
  });

  it('draws them touch.scale times larger after a finger', () => {
    const feel = {
      ...DEFAULT_FEEL,
      touch: { ...DEFAULT_FEEL.touch, scale: 2 },
    };
    const el = drawn({ ...HANDLES, touch: true, feel });
    expect(
      el.querySelector('[data-drawsmith-handle]')?.getAttribute('width')
    ).toBe('8');
  });
});
