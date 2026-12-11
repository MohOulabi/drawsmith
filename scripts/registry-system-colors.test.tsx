// @vitest-environment happy-dom
/* An editor shell told to follow the reader's system setting says so on
   its root until the page is live, and Lineweight's stylesheet answers
   that with Lampblack when the system prefers dark: the first paint is in
   the reader's mode with no script, and the mode the shell names once
   live has the same values. */

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { DiagramDoc } from '@drawsmith/core';
import { createDiagramStore } from '@drawsmith/core/edit';
import { renderToString } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { EditorShell } from '@/components/editor/editor-shell';

const CSS = readFileSync(
  join(
    import.meta.dirname,
    '..',
    'registry',
    'src',
    'styles',
    'lineweight.css'
  ),
  'utf8'
);

/** The declarations of the first block after `from`, one per line. */
function declarations(from: string): string[] {
  const start = CSS.indexOf('{', CSS.indexOf(from)) + 1;
  return CSS.slice(start, CSS.indexOf('}', start))
    .split('\n')
    .map(l => l.trim())
    .filter(l => l.startsWith('--'));
}

const DOC: DiagramDoc = {
  version: 1,
  nodes: [{ id: 'a', label: 'A' }],
  edges: [],
} as DiagramDoc;

describe("an editor shell in the reader's system colours", () => {
  it('says system on its root in the markup a server writes', () => {
    const html = renderToString(
      <EditorShell store={createDiagramStore({ doc: DOC })} colors='system' />
    );
    expect(html).toMatch(
      /^<div data-slot="editor" dir="ltr" data-theme="system"/
    );
    for (const colors of ['light', 'dark'] as const)
      expect(
        renderToString(
          <EditorShell
            store={createDiagramStore({ doc: DOC })}
            colors={colors}
          />
        )
      ).toContain(`data-theme="${colors}"`);
  });

  it('is Galley, and Lampblack when the system prefers dark, as the named modes give them', () => {
    expect(CSS).toContain(
      ":root,\n.light,\n[data-theme='light'],\n[data-theme='system'] {"
    );
    const media = CSS.indexOf(
      "@media (prefers-color-scheme: dark) {\n  [data-theme='system'] {"
    );
    expect(media).toBeGreaterThan(CSS.indexOf(".dark,\n[data-theme='dark'] {"));
    const lampblack = declarations(".dark,\n[data-theme='dark'] {");
    expect(lampblack.length).toBeGreaterThan(40);
    expect(declarations(CSS.slice(media, media + 60))).toEqual(lampblack);
  });
});
