import { describe, expect, it } from 'vitest';
import { renderDiagram } from '../render/render';
import { here, listFiles, readText } from '../schema/test-files';

/* Every corpus diagram laid out afresh and drawn, as a print of its SVG.
   Growing a diagram from the drawing on screen while its text arrives
   must never change the picture it ends on, which is this one. After a
   deliberate change to how diagrams are laid out or drawn, run the tests
   with `-u`. */

const CORPUS = here('../../../../corpus');
const FILES = [
  ...listFiles(`${CORPUS}/mermaid`, '.mmd'),
  ...listFiles(`${CORPUS}/json`, '.json'),
];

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

describe('a corpus diagram laid out afresh', () => {
  it('draws the same SVG, byte for byte', async () => {
    const lines: string[] = [];
    for (const file of FILES) {
      const out = await renderDiagram(readText(file));
      const name = file.slice(CORPUS.length + 1);
      lines.push(
        `${name} ${out.status === 'ok' ? print(out.svg) : out.status}`
      );
    }
    await expect(`${lines.join('\n')}\n`).toMatchFileSnapshot(
      './fixtures/fresh-prints.txt'
    );
  }, 120_000);
});
