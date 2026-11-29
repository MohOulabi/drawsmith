import { describe, expect, it } from 'vitest';
import { fromDrawio } from '.';

/* The fonts a file asks for, listed for a host to load if it chooses.
   Nothing is fetched: the reader only reads the text. */

function page(cells: string): string {
  return `<mxfile><diagram id="p" name="Page 1"><mxGraphModel><root><mxCell id="0"/><mxCell id="1" parent="0"/>${cells}</root></mxGraphModel></diagram></mxfile>`;
}

const box = (id: string, style: string) =>
  `<mxCell id="${id}" value="${id}" style="${style}" vertex="1" parent="1"><mxGeometry x="0" y="${id.length * 60}" width="80" height="40" as="geometry"/></mxCell>`;

async function read(text: string) {
  const out = await fromDrawio(text);
  if (out.status !== 'ok') throw new Error(out.status);
  return out;
}

describe('the fonts a draw.io file asks for', () => {
  it('lists each family once, with its source and how many use it', async () => {
    const out = await read(
      page(
        box(
          'a',
          'fontFamily=Recursive;fontSource=https%3A%2F%2Ffonts.googleapis.com%2Fcss%3Ffamily%3DRecursive;'
        ) +
          box('bb', 'fontFamily=Recursive;') +
          box('ccc', 'fontFamily=Inter;') +
          box('dddd', 'fontFamily=Helvetica;') +
          box('eeeee', '')
      )
    );
    expect(out.fonts).toEqual([
      {
        family: 'Recursive',
        source: 'https://fonts.googleapis.com/css?family=Recursive',
        count: 2,
      },
      { family: 'Inter', count: 1 },
    ]);
    // The document names the family, as it did before.
    expect(out.doc.nodes.find(n => n.id === 'a')?.style?.font).toBe(
      'Recursive'
    );
  });

  it('takes the source from any cell that gives one', async () => {
    const out = await read(
      page(
        box('a', 'fontFamily=Recursive;') +
          box(
            'bb',
            'fontFamily=Recursive;fontSource=https://example.com/recursive.css;'
          )
      )
    );
    expect(out.fonts).toEqual([
      {
        family: 'Recursive',
        source: 'https://example.com/recursive.css',
        count: 2,
      },
    ]);
  });

  it('keeps only an http or https source, and says when it leaves one out', async () => {
    for (const source of [
      'javascript:alert(1)',
      'data:text/css,x',
      'file:///etc/fonts.css',
      '/fonts/recursive.css',
      `https://example.com/${'x'.repeat(3000)}`,
    ]) {
      const out = await read(
        page(
          box(
            'a',
            `fontFamily=Recursive;fontSource=${encodeURIComponent(source)};`
          )
        )
      );
      expect(out.fonts).toEqual([{ family: 'Recursive', count: 1 }]);
      expect(
        out.warnings.some(
          w => w.code === 'unsafe-link' && w.message.includes('Recursive')
        )
      ).toBe(true);
    }
  });

  it('is empty for a file that names no font but the default', async () => {
    const out = await read(page(box('a', 'fontFamily=Helvetica;')));
    expect(out.fonts).toEqual([]);
  });
});
