// @vitest-environment happy-dom
/* The overlay components: each one replaces what its overlay draws,
   gives it a class, or removes it, and what none names stays as it is. */

import type { DiagramDoc } from '@drawsmith/core';
import { createDiagramStore } from '@drawsmith/core/edit';
import {
  EMPTY_OVERLAY,
  OVERLAY_NAMES,
  type Overlay,
  type OverlayName,
} from '@drawsmith/dom/edit';
import { act, cleanup, render, waitFor } from '@testing-library/react';
import {
  createRef,
  type ReactElement,
  type ReactNode,
  type RefObject,
  useState,
  useSyncExternalStore,
} from 'react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { Canvas, type CanvasHandle } from './canvas';
import { OverlayLayer } from './overlay';
import {
  createOverlaySettings,
  OVERLAY_COMPONENTS,
  type OverlayItem,
  type OverlayItems,
  OverlaySettingsContext,
} from './overlays';
import { EVERYTHING, REFUSED } from './test-overlay';

afterEach(cleanup);

// The ring of a long press is drawn still, as for reduced motion.
beforeAll(() => {
  window.matchMedia = (() => ({
    matches: true,
    addEventListener() {},
    removeEventListener() {},
  })) as unknown as Window['matchMedia'];
});

/** The overlay layer alone, with what the components beside it say. */
function Layer(props: { overlay: Overlay; children?: ReactNode }) {
  const [settings] = useState(createOverlaySettings);
  const looks = useSyncExternalStore(
    settings.subscribe,
    settings.get,
    settings.get
  );
  return (
    <OverlaySettingsContext.Provider value={settings}>
      <svg aria-hidden='true'>
        <OverlayLayer overlay={props.overlay} looks={looks} />
      </svg>
      {props.children}
    </OverlaySettingsContext.Provider>
  );
}

function layer(children?: ReactNode, overlay: Overlay = EVERYTHING): Element {
  return render(<Layer overlay={overlay}>{children}</Layer>).container;
}

function of(root: Element, name: string): Element[] {
  return [...root.querySelectorAll(`[data-drawsmith-overlay="${name}"]`)];
}

type LookName = keyof OverlayItems;

/** A component whose look can be replaced, whatever its item. */
type Look = (props: {
  show?: boolean;
  className?: string;
  children?: (item: OverlayItem) => ReactNode;
}) => null;

function look(name: keyof typeof OVERLAY_COMPONENTS): Look {
  return OVERLAY_COMPONENTS[name] as unknown as Look;
}

/** Each overlay whose look can be replaced, with its component and how
 *  many items of it the overlay holding everything draws. */
const LOOKS: readonly [LookName, Look, number][] = [
  // Two selected, one under the pointer, the entered group, the focus.
  ['selection', look('Selection'), 5],
  ['selectedRow', look('SelectedRow'), 1],
  ['marquee', look('Marquee'), 1],
  ['guides', look('Guides'), 1],
  ['resizeHandles', look('ResizeHandles'), 2],
  ['rotateHandle', look('RotateHandle'), 1],
  // Two ends, a bend, a middle and the label's mark.
  ['lineHandles', look('LineHandles'), 5],
  ['connectPoints', look('ConnectPoints'), 3],
  // The line, the target, its side, the merge, the slide, a moved line.
  ['connectPreview', look('ConnectPreview'), 6],
  ['dropMarks', look('DropMarks'), 3],
  ['ghost', look('Ghost'), 1],
  ['regions', look('Regions'), 2],
  ['hint', look('Hint'), 1],
  ['holdRing', look('HoldRing'), 1],
];

type Part = (props: { show?: boolean; className?: string }) => null;

/** The layer with one component there or not. */
function Shown({ part: Said, on }: { part: Part; on: boolean }): ReactElement {
  return (
    <Layer overlay={EVERYTHING}>{on ? <Said className='mine' /> : null}</Layer>
  );
}

describe('an overlay with nothing said of it', () => {
  it('names every item it draws', () => {
    const root = layer();
    for (const [name] of LOOKS)
      expect(of(root, name).length, name).toBeGreaterThan(0);
  });

  it('is drawn the same beside a component that names another', () => {
    const plain = layer().innerHTML;
    cleanup();
    const beside = layer(<Canvas.Hint />).innerHTML;
    expect(beside).toBe(plain);
  });
});

describe.each(LOOKS)('Canvas.%s', (name, Part, count) => {
  it('draws a host’s element for each item, in a group of the library’s', () => {
    const items: OverlayItem[] = [];
    const root = layer(
      <Part>
        {(item: OverlayItem) => {
          items.push(item);
          return <circle data-own={name} r={3} />;
        }}
      </Part>
    );
    const own = [...root.querySelectorAll(`[data-own="${name}"]`)];
    expect(own.length).toBe(count);
    for (const el of own) {
      // The group is the library's: the name and the state words are on
      // it, and nothing is on the host's element.
      const group = el.parentElement;
      expect(group?.tagName.toLowerCase()).toBe('g');
      expect(group?.getAttribute('data-drawsmith-overlay')).toBe(name);
      expect(el.attributes.length).toBe(2);
    }
    for (const item of items) {
      expect(item.zoom).toBe(EVERYTHING.zoom);
      expect(item.default).toBeTruthy();
    }
    // Every other overlay is drawn as it was.
    const plain = layer();
    for (const [other] of LOOKS)
      if (other !== name)
        expect(
          of(root, other).map(e => e.outerHTML),
          other
        ).toEqual(of(plain, other).map(e => e.outerHTML));
  });

  it('keeps the library’s look for an item whose own look is returned', () => {
    const plain = layer().innerHTML;
    cleanup();
    const kept = layer(
      <Part>{(item: OverlayItem) => item.default}</Part>
    ).innerHTML;
    expect(kept).toBe(plain);
  });

  it('adds a class to everything it draws and to nothing else', () => {
    const root = layer(<Part className='mine' />);
    const marked = [...root.querySelectorAll('.mine')];
    expect(marked.length).toBeGreaterThan(0);
    for (const el of marked)
      expect(el.getAttribute('data-drawsmith-overlay')).toBe(name);
    for (const el of of(root, name))
      expect(el.classList.contains('mine')).toBe(true);
    // A replaced look carries the class too.
    cleanup();
    const replaced = layer(
      <Part className='mine'>{() => <circle data-own r={3} />}</Part>
    );
    for (const el of replaced.querySelectorAll('[data-own]'))
      expect(el.parentElement?.classList.contains('mine')).toBe(true);
  });

  it('says nothing more once it is taken away', () => {
    const { container, rerender } = render(<Shown part={Part} on />);
    expect(container.querySelectorAll('.mine').length).toBeGreaterThan(0);
    rerender(<Shown part={Part} on={false} />);
    expect(container.querySelectorAll('.mine').length).toBe(0);
  });
});

describe('what a host’s function is given', () => {
  it('is a connection point’s place, node, side and states', () => {
    const seen: OverlayItems['connectPoints'][] = [];
    const root = layer(
      <Canvas.ConnectPoints>
        {point => {
          seen.push(point);
          return <path d='M0 -6L6 6H-6Z' />;
        }}
      </Canvas.ConnectPoints>
    );
    expect(seen.map(p => [p.id, p.port, p.hovered, p.active])).toEqual([
      ['a', 'top', false, false],
      ['a', 'right', true, false],
      ['b', 'left', false, true],
    ]);
    const groups = of(root, 'connectPoints');
    // Put at the point, in screen pixels whatever the zoom.
    expect(groups[0]?.getAttribute('transform')).toBe(
      'translate(70 0) scale(0.5)'
    );
    expect(groups[1]?.getAttribute('data-drawsmith-state')).toBe('hovered');
    expect(groups[2]?.getAttribute('data-drawsmith-state')).toBe('active');
    expect(groups[0]?.hasAttribute('data-drawsmith-state')).toBe(false);
  });

  it('is a handle’s name with whether the pointer rests on or holds it', () => {
    const seen: OverlayItems['resizeHandles'][] = [];
    const root = layer(
      <Canvas.ResizeHandles>
        {handle => {
          seen.push(handle);
          return <rect x={-4} y={-4} width={8} height={8} />;
        }}
      </Canvas.ResizeHandles>,
      {
        ...EVERYTHING,
        touch: true,
        pointed: {
          target: { kind: 'handle', id: 'a', handle: 'se' },
          pressed: true,
        },
      }
    );
    expect(seen.map(h => [h.handle, h.hovered, h.pressed, h.touch])).toEqual([
      ['nw', false, false, true],
      ['se', false, true, true],
    ]);
    // The box round several stays the library's, and has no state.
    const groups = of(root, 'resizeHandles').filter(e => e.tagName === 'g');
    expect(groups[0]?.getAttribute('data-drawsmith-state')).toBe('touch');
    expect(groups[1]?.getAttribute('data-drawsmith-state')).toBe(
      'pressed touch'
    );
    // Turned with its node.
    expect(groups[0]?.getAttribute('transform')).toContain('rotate(30)');
  });

  it('is each outline with what it is round', () => {
    const seen: OverlayItems['selection'][] = [];
    layer(
      <Canvas.Selection>
        {outline => {
          seen.push(outline);
          return outline.default;
        }}
      </Canvas.Selection>
    );
    const said = seen.map(o =>
      [
        o.id,
        o.selected && 'selected',
        o.hovered && 'hovered',
        o.entered && 'entered',
        o.focused && 'focused',
      ]
        .filter(Boolean)
        .join(' ')
    );
    expect(said.sort()).toEqual(
      [
        'a focused',
        'a selected',
        'ab selected',
        'b hovered',
        'g entered',
      ].sort()
    );
  });

  it('is each part of a connection being drawn, by type', () => {
    const types: string[] = [];
    layer(
      <Canvas.ConnectPreview>
        {part => {
          types.push(part.type);
          return part.default;
        }}
      </Canvas.ConnectPreview>
    );
    expect(types.sort()).toEqual(
      ['line', 'merge', 'moved', 'side', 'slide', 'target'].sort()
    );
    cleanup();
    const refused: string[] = [];
    const root = layer(
      <Canvas.ConnectPreview>
        {part => {
          refused.push(
            part.type === 'line' ? `line ${part.refused}` : part.type
          );
          return <circle r={2} />;
        }}
      </Canvas.ConnectPreview>,
      REFUSED
    );
    expect(refused.sort()).toEqual(['line true', 'merge', 'refused']);
    expect(
      of(root, 'connectPreview').map(g =>
        g.getAttribute('data-drawsmith-state')
      )
    ).toContain('refused');
  });

  it('is a line’s handles by type', () => {
    const types: string[] = [];
    layer(
      <Canvas.LineHandles>
        {handle => {
          types.push(handle.type);
          return handle.default;
        }}
      </Canvas.LineHandles>
    );
    expect(types.sort()).toEqual(['bend', 'end', 'end', 'label', 'middle']);
  });
});

const DOC: DiagramDoc = {
  version: 1,
  nodes: [
    { id: 'a', label: 'Start', x: 0, y: 0 },
    { id: 'b', label: 'End', x: 240, y: 0 },
  ],
  edges: [{ id: 'ab', from: 'a', to: 'b' }],
};

/** The component of each overlay a session works out. */
const PARTS: Record<OverlayName, Part> = {
  selection: OVERLAY_COMPONENTS.Selection,
  selectedRow: OVERLAY_COMPONENTS.SelectedRow,
  marquee: OVERLAY_COMPONENTS.Marquee,
  guides: OVERLAY_COMPONENTS.Guides,
  resizeHandles: OVERLAY_COMPONENTS.ResizeHandles,
  rotateHandle: OVERLAY_COMPONENTS.RotateHandle,
  lineHandles: OVERLAY_COMPONENTS.LineHandles,
  connectPoints: OVERLAY_COMPONENTS.ConnectPoints,
  connectPreview: OVERLAY_COMPONENTS.ConnectPreview,
  dropMarks: OVERLAY_COMPONENTS.DropMarks,
  ghost: OVERLAY_COMPONENTS.Ghost,
  regions: OVERLAY_COMPONENTS.Regions,
  kindHandles: OVERLAY_COMPONENTS.KindHandles,
  hint: OVERLAY_COMPONENTS.Hint,
  holdRing: OVERLAY_COMPONENTS.HoldRing,
  textField: OVERLAY_COMPONENTS.TextField,
};

/** A canvas with one overlay turned off, or none. */
function Switched(props: {
  off: OverlayName | null;
  at: RefObject<CanvasHandle | null>;
}): ReactElement {
  const store = useState(() => createDiagramStore({ doc: DOC }))[0];
  const Said = props.off ? PARTS[props.off] : null;
  return (
    <Canvas store={store} ref={props.at}>
      {Said ? <Said show={false} /> : null}
    </Canvas>
  );
}

async function canvas(children?: ReactNode) {
  const store = createDiagramStore({ doc: DOC });
  const ref = createRef<CanvasHandle>();
  const view = render(
    <Canvas store={store} ref={ref}>
      {children}
    </Canvas>
  );
  await waitFor(() =>
    expect(
      view.container.querySelectorAll('[data-drawsmith-kind="node"]').length
    ).toBe(2)
  );
  return { store, ref, ...view };
}

describe('the components inside a canvas', () => {
  it('draw nothing themselves and leave every overlay on', async () => {
    const { store, container } = await canvas(
      <>
        <Canvas.Selection />
        <Canvas.ConnectPoints />
      </>
    );
    act(() => store.select(['a']));
    expect(of(container, 'selection').length).toBe(1);
    expect(of(container, 'resizeHandles').length).toBe(8);
    expect(of(container, 'rotateHandle').length).toBe(1);
    expect(of(container, 'connectPoints').length).toBe(4);
    expect(of(container, 'status').length).toBe(1);
  });

  it('remove an overlay from the first drawing on, and nothing else', async () => {
    const { store, container } = await canvas(
      <Canvas.ResizeHandles show={false} />
    );
    act(() => store.select(['a']));
    expect(of(container, 'resizeHandles').length).toBe(0);
    expect(container.querySelector('.drawsmith-handles')).toBeNull();
    expect(of(container, 'selection').length).toBe(1);
    expect(of(container, 'rotateHandle').length).toBe(1);
    expect(of(container, 'connectPoints').length).toBe(4);
  });

  it('replace a connection point where the library drew it', async () => {
    const { store, container } = await canvas(
      <Canvas.ConnectPoints className='arrow'>
        {point => <path data-side={point.port} d='M0 -6L6 6H-6Z' />}
      </Canvas.ConnectPoints>
    );
    act(() => store.select(['a']));
    const points = of(container, 'connectPoints');
    expect(points.length).toBe(4);
    for (const g of points) {
      expect(g.classList.contains('arrow')).toBe(true);
      expect(g.getAttribute('transform')).toMatch(/^translate\(/);
      expect(g.querySelector('path[data-side]')).not.toBeNull();
    }
    expect(container.querySelector('.drawsmith-connect-point')).toBeNull();
  });

  it('tell the session of each overlay turned off, and on again', async () => {
    const ref = createRef<CanvasHandle>();
    const { container, rerender } = render(<Switched off={null} at={ref} />);
    await waitFor(() =>
      expect(
        container.querySelectorAll('[data-drawsmith-kind="node"]').length
      ).toBe(2)
    );
    const session = ref.current?.getSession();
    if (!session) throw new Error('no session');
    const told = vi.spyOn(session, 'setOverlays');
    for (const name of OVERLAY_NAMES) {
      rerender(<Switched off={name} at={ref} />);
      expect(told.mock.lastCall?.[0], name).toEqual({ [name]: false });
      rerender(<Switched off={null} at={ref} />);
      expect(told.mock.lastCall?.[0], name).toBeUndefined();
    }
  });

  it('take the status region away with a warning said once', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { container } = await canvas(<Canvas.Status show={false} />);
    expect(container.querySelector('[role="status"]')).toBeNull();
    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0]?.[0])).toContain('Canvas.Status');
    warn.mockRestore();
  });

  it('give the status region and the text field a class', async () => {
    const { store, container } = await canvas(
      <>
        <Canvas.Status className='said' />
        <Canvas.TextField className='field' />
      </>
    );
    const status = container.querySelector('[role="status"]');
    expect(status?.className).toBe('drawsmith-status said');
    act(() => store.select(['a']));
    act(() => {
      container
        .querySelector('svg')
        ?.dispatchEvent(
          new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })
        );
    });
    expect(container.querySelector('textarea')).not.toBeNull();
    expect(of(container, 'textField')[0]?.classList.contains('field')).toBe(
      true
    );
  });

  it('refuse to be used outside a canvas', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(() => render(<Canvas.Guides />)).toThrow(
      '<Canvas.Guides> goes inside <Canvas>.'
    );
    error.mockRestore();
  });
});

// Kept so an overlay added to a session without a component fails here.
it('has a component for every overlay a session works out', () => {
  expect(Object.keys(PARTS).sort()).toEqual([...OVERLAY_NAMES].sort());
  expect(EMPTY_OVERLAY.connect).toBeNull();
});
