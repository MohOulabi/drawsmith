// @vitest-environment node
/* A fill that fades, drawn on a server: each drawing names its gradients
   with ids of its own, which its paths point at, so two drawings of one
   document on a page never paint with each other's. */

import { renderToString } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { gradients } from '../../../core/src/svg/test-docs';
import { ServerDiagram, StaticDiagram } from './server';

const ids = (html: string): string[] =>
  [...html.matchAll(/<linearGradient id="([^"]+)"/g)].map(m => m[1] ?? '');

describe('gradients on a server', () => {
  it('are scoped to each drawing, and its paths name them', async () => {
    const { doc } = gradients();
    const html =
      renderToString(await StaticDiagram({ doc })) +
      renderToString(await StaticDiagram({ doc, colors: 'dark' })) +
      renderToString(await ServerDiagram({ doc }));
    const all = ids(html);
    expect(all.length).toBeGreaterThan(0);
    expect(new Set(all).size).toBe(all.length);
    for (const id of all) {
      expect(id).toMatch(/-gradient-[0-9a-f]+$/);
      expect(html).toContain(`fill="url(#${id}) `);
    }
    expect(html).not.toMatch(/url\(#gradient-/);
  });
});
