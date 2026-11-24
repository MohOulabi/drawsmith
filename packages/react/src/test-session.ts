/* Test support: an svg for an editing session in happy-dom, which lays
   nothing out, so the canvas is given a size by hand and animation frames
   are run by the tests. Nothing in the package entries imports this. */

import { afterEach, beforeEach, vi } from 'vitest';

/** What a test file gets from `setUpSessions`. */
export interface Sessions {
  /** Runs the animation frames asked for, and those they ask for. */
  runFrames(): void;
  /** The svg of this test, 1000 by 800. */
  svg(): SVGSVGElement;
}

/** Sets up a fresh svg and frame queue for each test of the file. */
export function setUpSessions(): Sessions {
  let frames = new Map<number, FrameRequestCallback>();
  let next = 1;
  let svg: SVGSVGElement;

  beforeEach(() => {
    frames = new Map();
    next = 1;
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation(fn => {
      const id = next++;
      frames.set(id, fn);
      return id;
    });
    vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(id => {
      frames.delete(id);
    });
    svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    document.body.append(svg);
    svg.getBoundingClientRect = () =>
      ({ left: 0, top: 0, x: 0, y: 0, width: 1000, height: 800 }) as DOMRect;
    Object.defineProperty(svg, 'clientWidth', { value: 1000 });
    Object.defineProperty(svg, 'clientHeight', { value: 800 });
    Object.defineProperty(svg, 'clientLeft', { value: 0 });
    Object.defineProperty(svg, 'clientTop', { value: 0 });
  });

  afterEach(() => {
    svg.remove();
    vi.restoreAllMocks();
  });

  return {
    runFrames() {
      for (let i = 0; i < 100 && frames.size > 0; i++) {
        const batch = [...frames.values()];
        frames.clear();
        for (const fn of batch) fn(performance.now());
      }
    },
    svg: () => svg,
  };
}
