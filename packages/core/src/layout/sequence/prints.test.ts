import { describe, expect, it } from 'vitest';
import { prepareRender, renderDiagram } from '../../render/render';
import { here, listFiles, readText } from '../../schema/test-files';

/* Every sequence fixture laid out and drawn, as a print of its SVG. The
   fixtures named `placed-` give every lifeline a place and every message
   a height, so they are drawn by the path that keeps an author's places,
   which nothing else of the corpus reaches with a fragment, a note or a
   created lifeline. After a deliberate change to how sequence diagrams
   are laid out or drawn, run the tests with `-u`. */

const FIXTURES = here('../layout/sequence/fixtures');

/** A 64-bit FNV-1a print of a string, as hex. */
function print(text: string): string {
  let a = 0x811c9dc5;
  let b = 0xcbf29ce4;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    a = Math.imul(a ^ c, 0x01000193) >>> 0;
    b = Math.imul(b ^ c ^ (a >>> 7), 0x01000193) >>> 0;
  }
  return a.toString(16).padStart(8, '0') + b.toString(16).padStart(8, '0');
}

describe('a sequence fixture', () => {
  it('draws the same SVG, byte for byte', async () => {
    const lines: string[] = [];
    for (const file of listFiles(FIXTURES, '.json')) {
      const out = await renderDiagram(readText(file));
      const name = file.slice(FIXTURES.length + 1);
      lines.push(
        `${name} ${out.status === 'ok' ? print(out.svg) : out.status}`
      );
    }
    await expect(`${lines.join('\n')}\n`).toMatchFileSnapshot(
      './fixtures/prints.txt'
    );
  }, 60_000);

  it.each(listFiles(FIXTURES, '.json').filter(f => f.includes('/placed-')))(
    '%s keeps every place its author gave',
    async file => {
      const out = await prepareRender(readText(file));
      if (out.status !== 'ok') throw new Error(`not drawn: ${out.status}`);
      const box = new Map(out.geometry.nodes.map(n => [n.id, n]));
      const path = new Map(out.geometry.edges.map(e => [e.id, e]));
      const lifelines = out.doc.nodes.filter(n => n.shape === 'lifeline');
      expect(lifelines.length).toBeGreaterThan(1);
      for (const n of lifelines)
        expect(box.get(n.id)).toMatchObject({ x: n.x, y: n.y });
      for (const e of out.doc.edges)
        expect(path.get(e.id)?.points[0]?.y).toBe(e.y);
    }
  );
});
