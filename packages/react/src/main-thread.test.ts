// @vitest-environment happy-dom

import { createDiagramStore } from '@drawsmith/core/edit';
import type { LayoutWorker } from '@drawsmith/core/layout';
import { createEditor } from '@drawsmith/dom/edit';
import { describe, expect, it, vi } from 'vitest';
import { drawDiagram } from './diagram/draw';
import { setUpSessions } from './test-session';

const sessions = setUpSessions();

/** A worker that fails as soon as it is given work, as one whose file
 *  could not be loaded does. */
function brokenWorker(): LayoutWorker {
  const failed: ((event: { data?: unknown }) => void)[] = [];
  return {
    postMessage() {
      queueMicrotask(() => {
        for (const l of failed) l({});
      });
    },
    terminate() {},
    addEventListener(type, listener) {
      if (type === 'error') failed.push(listener);
    },
  };
}

const SOURCE = 'flowchart LR\n  a --> b\n  b --> c';
const DOC = {
  version: 1 as const,
  nodes: [
    { id: 'a', label: 'One' },
    { id: 'b', label: 'Two' },
  ],
  edges: [{ id: 'e', from: 'a', to: 'b' }],
};

// Layout that falls back to the main thread says so wherever a host reads
// what a drawing had to say.
describe('a layout worker that cannot start', () => {
  it("is named in the viewer's warnings", async () => {
    const result = await drawDiagram(
      { source: SOURCE },
      { worker: brokenWorker }
    );
    expect(result?.status).toBe('ok');
    expect(
      result?.warnings.filter(w => w.code === 'main-thread').map(w => w.from)
    ).toEqual(['layout']);
  });

  it("is named in the editor's warnings, which useDiagramWarnings reads", async () => {
    const editor = createEditor(sessions.svg(), {
      store: createDiagramStore({ doc: DOC }),
      worker: brokenWorker,
    });
    await vi.waitFor(() => expect(editor.getStatus()).toBe('ok'));
    sessions.runFrames();
    expect(editor.getWarnings().map(n => n.code)).toContain('main-thread');
    editor.destroy();
  });
});
