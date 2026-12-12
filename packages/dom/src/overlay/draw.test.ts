// @vitest-environment happy-dom
import { defaultLooks } from '@drawsmith/dom/overlay';
import { describe, expect, it } from 'vitest';
import { EMPTY_OVERLAY, type Overlay } from '../session/overlay';
import { drawOverlays } from './draw';

const SVG = 'http://www.w3.org/2000/svg';

/** A session that hands out `overlay` until `set` gives another. */
function source(first: Overlay) {
  let overlay = first;
  const listeners = new Set<() => void>();
  return {
    getOverlay: () => overlay,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    set(next: Overlay) {
      overlay = next;
      for (const fn of listeners) fn();
    },
    listening: () => listeners.size,
  };
}

function layer(): SVGGElement {
  const svg = document.createElementNS(SVG, 'svg');
  document.body.append(svg);
  const g = document.createElementNS(SVG, 'g');
  svg.append(g);
  return g;
}

function withPorts(...ports: [number, number][]): Overlay {
  return {
    ...EMPTY_OVERLAY,
    connect: {
      ports: ports.map(([x, y], i) => ({
        id: 'a',
        port: `p${i}`,
        x,
        y,
        active: false,
        hovered: false,
      })),
      ends: [],
      preview: null,
      target: null,
      side: null,
      head: false,
      refused: null,
      slide: null,
    },
  };
}

const points = (g: Element) => [
  ...g.querySelectorAll('[data-drawsmith-overlay="connectPoints"]'),
];

describe('drawOverlays', () => {
  it('changes the elements that changed and keeps the rest', () => {
    const editor = source(withPorts([0, 0], [10, 0], [20, 0]));
    const g = layer();
    drawOverlays(editor, g);
    const [a, b, c] = points(g);
    editor.set(withPorts([0, 0], [10, 5], [20, 0]));
    const after = points(g);
    expect(after[0]).toBe(a);
    expect(after[1]).toBe(b);
    expect(after[2]).toBe(c);
    expect(after[1]?.getAttribute('cy')).toBe('5');
    editor.set(withPorts([0, 0], [20, 0]));
    expect(points(g)).toHaveLength(2);
    expect(points(g)[0]).toBe(a);
  });

  it('puts a replaced look at the item’s place with its name and state', () => {
    const editor = source({
      ...withPorts([30, 40]),
      zoom: 2,
      touch: true,
    });
    const g = layer();
    drawOverlays(editor, g, {
      ...defaultLooks,
      connectPoints: () => [
        { type: 'path', d: 'M-5 3 L0 -5 L5 3 Z', className: 'arrow' },
      ],
    });
    const group = g.querySelector('[data-drawsmith-overlay="connectPoints"]');
    expect(group?.tagName).toBe('g');
    expect(group?.getAttribute('data-drawsmith-state')).toBe('touch');
    expect(group?.getAttribute('transform')).toBe(
      `translate(30 40) scale(${1 / (2 / EMPTY_OVERLAY.feel.touch.scale)})`
    );
    expect(group?.innerHTML).toBe(
      '<path d="M-5 3 L0 -5 L5 3 Z" class="arrow"></path>'
    );
  });

  it('keeps the library’s look where a host’s look returns it', () => {
    const editor = source(withPorts([0, 0], [10, 0]));
    const plain = layer();
    drawOverlays(editor, plain);
    const g = layer();
    drawOverlays(editor, g, {
      connectPoints: point =>
        point.port === 'p0'
          ? point.default
          : [{ type: 'circle', cx: 0, cy: 0, r: 3 }],
    });
    const [first, second] = points(g);
    expect(first?.outerHTML).toBe(points(plain)[0]?.outerHTML);
    expect(second?.tagName).toBe('g');
  });

  it('draws nothing again for the same overlay, and stops', () => {
    const editor = source(withPorts([0, 0]));
    const g = layer();
    const stop = drawOverlays(editor, g);
    const root = g.firstElementChild;
    expect(root?.getAttribute('class')).toBe('drawsmith-overlay');
    expect(root?.getAttribute('pointer-events')).toBe('none');
    const before = root?.innerHTML;
    editor.set(editor.getOverlay());
    expect(root?.innerHTML).toBe(before);
    stop();
    expect(g.children).toHaveLength(0);
    expect(editor.listening()).toBe(0);
  });
});
