// @vitest-environment happy-dom
import { act, cleanup, render, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  DiagramProgress,
  DiagramResult,
  DrawDiagramOptions,
} from './draw';

/* A first drawing that takes a while: the hook carries the step it is at,
   and the viewer says it in words after half a second, once, through its
   status region. The chain is stood in for, so each step is held until
   the test lets it go. */

interface Held {
  options: DrawDiagramOptions;
  finish: (result: DiagramResult | null) => void;
}

const held: Held[] = [];

vi.mock('./draw', async original => ({
  ...(await original<typeof import('./draw')>()),
  drawDiagram: (_: unknown, options: DrawDiagramOptions) =>
    new Promise<DiagramResult | null>(finish => {
      held.push({ options, finish });
    }),
}));

const { Diagram } = await import('./diagram');
const { useDiagramScene } = await import('./use-diagram-scene');
const { progressWords, SAY_PROGRESS_AFTER } = await import('./states');

const LAYING_OUT: DiagramProgress = {
  step: 'laying-out',
  nodes: 2000,
  edges: 2400,
};

function empty(): DiagramResult {
  return {
    status: 'empty',
    reason: 'empty',
    warnings: [],
  };
}

beforeEach(() => {
  held.length = 0;
  vi.useFakeTimers();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('the loading state', () => {
  it('carries the step a first drawing is at', async () => {
    const { result } = renderHook(() =>
      useDiagramScene({ source: 'flowchart LR\n  a --> b', streaming: false })
    );
    expect(result.current).toMatchObject({ status: 'loading' });
    expect(result.current).not.toHaveProperty('progress');
    await act(async () => held[0]?.options.onProgress?.(LAYING_OUT));
    expect(result.current).toMatchObject({
      status: 'loading',
      progress: LAYING_OUT,
    });
    await act(async () => held[0]?.finish(empty()));
    expect(result.current.status).toBe('empty');
    expect(result.current).not.toHaveProperty('progress');
  });

  it('is not told how text that is arriving is going', async () => {
    renderHook(() =>
      useDiagramScene({ source: 'flowchart LR\n  a --> b', streaming: true })
    );
    await act(async () => vi.advanceTimersByTime(50));
    expect(held).toHaveLength(1);
    expect(held[0]?.options.onProgress).toBeUndefined();
  });
});

describe('the words', () => {
  it('name the step and count the nodes', () => {
    expect(progressWords(undefined)).toBe('Reading the diagram…');
    expect(progressWords({ step: 'reading' })).toBe('Reading the diagram…');
    expect(progressWords({ step: 'measuring', nodes: 1, edges: 0 })).toBe(
      'Measuring 1 node…'
    );
    expect(progressWords(LAYING_OUT)).toBe('Laying out 2,000 nodes…');
    expect(progressWords({ step: 'drawing', nodes: 200, edges: 250 })).toBe(
      'Drawing 200 nodes…'
    );
  });
});

describe('<Diagram> while a first drawing takes a while', () => {
  function status(container: HTMLElement): string {
    const regions = [...container.querySelectorAll('[role="status"]')];
    return regions.map(r => r.textContent).join('|');
  }

  it('stays quiet for half a second, then says what it is doing once', async () => {
    const { container } = render(
      <Diagram source={'flowchart LR\n  a --> b'} streaming={false} />
    );
    await act(async () => held[0]?.options.onProgress?.(LAYING_OUT));
    await act(async () => vi.advanceTimersByTime(SAY_PROGRESS_AFTER - 10));
    expect(container.querySelector('[data-drawsmith-progress]')).toBeNull();
    expect(container.textContent).not.toContain('Laying out');

    await act(async () => vi.advanceTimersByTime(20));
    const shown = container.querySelector('[data-drawsmith-progress]');
    expect(shown?.textContent).toBe('Laying out 2,000 nodes…');
    expect(shown?.getAttribute('aria-hidden')).toBe('true');
    // Said once, in the diagram's own status region.
    const root = container.firstElementChild as HTMLElement;
    const own = root.lastElementChild as HTMLElement;
    expect(own.getAttribute('role')).toBe('status');
    expect(own.textContent).toBe('Laying out 2,000 nodes…');

    // The next step is shown, and not said again.
    await act(async () =>
      held[0]?.options.onProgress?.({ ...LAYING_OUT, step: 'drawing' })
    );
    expect(shown?.textContent).toBe('Drawing 2,000 nodes…');
    expect(own.textContent).toBe('Laying out 2,000 nodes…');

    // Once the wait is over, the words go.
    await act(async () => held[0]?.finish(empty()));
    expect(container.querySelector('[data-drawsmith-progress]')).toBeNull();
    expect(own.textContent).toBe('');
    expect(status(container)).not.toContain('Laying out');
  });

  it('says nothing for a drawing that is done sooner', async () => {
    const { container } = render(
      <Diagram source={'flowchart LR\n  a --> b'} streaming={false} />
    );
    await act(async () => held[0]?.options.onProgress?.(LAYING_OUT));
    await act(async () => vi.advanceTimersByTime(SAY_PROGRESS_AFTER / 2));
    await act(async () => held[0]?.finish(empty()));
    await act(async () => vi.advanceTimersByTime(SAY_PROGRESS_AFTER * 2));
    expect(container.textContent).not.toContain('Laying out');
  });

  it('never says it while text is arriving', async () => {
    const { container } = render(
      <Diagram source={'flowchart LR\n  a --> b'} streaming />
    );
    await act(async () => vi.advanceTimersByTime(SAY_PROGRESS_AFTER * 4));
    expect(container.querySelector('[data-drawsmith-progress]')).toBeNull();
    expect(container.textContent).not.toMatch(/Reading|Laying out/);
  });

  it("hands a host's own view the state and whether it is slow", async () => {
    const calls: [string | undefined, boolean][] = [];
    render(
      <Diagram
        source={'flowchart LR\n  a --> b'}
        streaming={false}
        renderLoading={(state, slow) => {
          calls.push([state.progress?.step, slow]);
          return null;
        }}
      />
    );
    await act(async () => held[0]?.options.onProgress?.(LAYING_OUT));
    await act(async () => vi.advanceTimersByTime(SAY_PROGRESS_AFTER + 10));
    expect(calls.at(-1)).toEqual(['laying-out', true]);
    expect(calls.some(([, slow]) => !slow)).toBe(true);
  });
});
