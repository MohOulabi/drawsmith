// @vitest-environment happy-dom
import type { DiagramDoc } from '@drawsmith/core';
import { DEFAULT_THEME } from '@drawsmith/core/theme';
import { describe, expect, it } from 'vitest';
import { DEFAULT_LABEL_SIZE } from '../viewport';
import { setUpSessions } from './test-session';

// A flow far wider than the 1000 pixel canvas of the tests: fitted whole,
// its labels would be about a quarter of their size.
const WIDE: DiagramDoc = {
  version: 1,
  kind: 'flowchart',
  nodes: Array.from({ length: 12 }, (_, i) => ({
    id: `n${i}`,
    label: `Step ${i}`,
    x: i * 360,
    y: 0,
  })),
  edges: [],
};

const s = setUpSessions();

describe('readableFit', () => {
  it('reads labels at the default theme label size', () => {
    expect(DEFAULT_LABEL_SIZE).toBe(DEFAULT_THEME.node.fontSize);
  });

  it('is off by default: the first view shows the whole diagram', async () => {
    const { editor } = await s.open(WIDE);
    expect(editor.viewport.get().zoom).toBeLessThan(0.3);
  });

  it('opens at the label size from the left, and fit shows the whole', async () => {
    const { editor } = await s.open(WIDE, { readableFit: 12 });
    const view = editor.viewport.get();
    expect(view.zoom).toBeCloseTo(12 / DEFAULT_THEME.node.fontSize, 9);
    const first = editor.getGeometry()?.nodes.find(n => n.id === 'n0');
    expect(first).toBeDefined();
    const left = (first?.x ?? 0) * view.zoom + view.x;
    expect(left).toBeGreaterThanOrEqual(0);
    expect(left).toBeLessThan(80);
    editor.viewport.fit();
    expect(editor.viewport.get().zoom).toBeLessThan(0.3);
  });
});
