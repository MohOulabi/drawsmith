import { describe, expect, it } from 'vitest';

import { coerceFile } from '../file/coerce';
import type { DiagramFile } from '../file/types';
import type { DiagramDoc } from '../model/types';
import { validateFile } from '../schema/validate-file';
import {
  type DrawioFileImported,
  type DrawioImported,
  fromDrawio,
  fromDrawioFile,
} from '.';
import { compressFile, DRAWIO_FIXTURES, fixture } from './test-helpers';
import { toDrawio } from './write';
import { thereFile } from './write/test-helpers';

async function readFile(text: string): Promise<DrawioFileImported> {
  const result = await fromDrawioFile(text);
  if (result.status !== 'ok') throw new Error(result.status);
  return result;
}

function linksOf(doc: DiagramDoc): Record<string, string | undefined> {
  return Object.fromEntries(doc.nodes.map(n => [n.id, n.link]));
}

describe('fromDrawioFile', () => {
  it('reads every page, with its id and name, links between pages kept', async () => {
    const result = await readFile(fixture('page-links.drawio'));
    const { file } = result;
    expect(file.pages.map(p => [p.id, p.name])).toEqual([
      ['intro', 'Introduction'],
      ['flow', 'Flow'],
      ['done', 'Done'],
    ]);
    expect(result.pages.map(p => p.name)).toEqual([
      'Introduction',
      'Flow',
      'Done',
    ]);
    expect(linksOf(file.pages[0]?.doc as DiagramDoc)).toEqual({
      start: '#page=flow',
      about: 'https://example.com/about',
    });
    expect(linksOf(file.pages[1]?.doc as DiagramDoc)).toEqual({
      order: '#page=done',
      back: '#page=intro',
    });
    // A link to a page the file does not have is left out, and the
    // warning says which page it was on.
    expect(linksOf(file.pages[2]?.doc as DiagramDoc)).toEqual({
      finished: undefined,
    });
    expect(result.warnings).toEqual([
      expect.objectContaining({
        code: 'unsafe-link',
        id: 'finished',
        page: 'Done',
        pageId: 'done',
      }),
    ]);
    expect(validateFile(file).ok).toBe(true);
    const coerced = coerceFile(file);
    expect(coerced.notes).toEqual([]);
    expect(coerced.file).toEqual(file);
  });

  it('gives each page what fromDrawio gives for it', async () => {
    for (const name of DRAWIO_FIXTURES) {
      // Links between pages are kept only when the file is read whole.
      if (name === 'page-links.drawio' || name === 'label-links.drawio')
        continue;
      const text = fixture(name);
      const whole = await readFile(text);
      for (const [i, page] of whole.file.pages.entries()) {
        const one = (await fromDrawio(text, { page: i })) as DrawioImported;
        expect(page.doc, `${name} page ${i}`).toEqual(one.doc);
      }
    }
  });

  it('puts the page on each warning, and says nothing of other pages', async () => {
    const result = await readFile(fixture('pages-layers.drawio'));
    expect(result.warnings.map(w => [w.code, w.page, w.pageId])).toEqual([
      ['layers-flattened', 'Overview', 'one'],
    ]);
    expect(result.file.pages.map(p => p.id)).toEqual(['one', 'two', 'three']);
  });

  it('reads compressed pages the same', async () => {
    const text = fixture('page-links.drawio');
    expect(await fromDrawioFile(await compressFile(text))).toEqual(
      await fromDrawioFile(text)
    );
  });

  it('gives pages with no usable id one of their own', async () => {
    const page = (id: string) =>
      `<diagram${id} name="P"><mxGraphModel><root><mxCell id="0"/></root></mxGraphModel></diagram>`;
    const { file } = await readFile(
      `<mxfile>${page(' id="a"')}${page(' id="a"')}${page('')}${page(' id="has space"')}</mxfile>`
    );
    expect(file.pages.map(p => p.id)).toEqual([
      'a',
      'page:1',
      'page:2',
      'page:3',
    ]);
  });

  it('answers as fromDrawio does for what is not a file', async () => {
    expect(await fromDrawioFile('')).toEqual(await fromDrawio(''));
    expect(await fromDrawioFile('<svg/>')).toEqual(await fromDrawio('<svg/>'));
    const none = await readFile('<mxfile></mxfile>');
    expect(none.file.pages).toHaveLength(1);
    expect(validateFile(none.file).ok).toBe(true);
  });
});

describe('fromDrawio and page links', () => {
  it('leaves a link to another page out and says to read the file whole', async () => {
    const result = (await fromDrawio(
      fixture('page-links.drawio')
    )) as DrawioImported;
    expect(linksOf(result.doc).start).toBeUndefined();
    const warning = result.warnings.find(w => w.id === 'start');
    expect(warning?.code).toBe('unsafe-link');
    expect(warning?.message).toContain('fromDrawioFile');
  });
});

describe('toDrawio with a file', () => {
  it('writes a document as it always has', async () => {
    const doc: DiagramDoc = {
      version: 1,
      nodes: [
        { id: 'a', label: 'A', x: 0, y: 0, link: '#page=x' },
        { id: 'b', label: 'B', x: 200, y: 0 },
      ],
      edges: [{ id: 'e', from: 'a', to: 'b' }],
    };
    const alone = await toDrawio(doc);
    const asPage = await toDrawio({
      version: 1,
      pages: [{ id: 'drawsmith', name: 'Page-1', doc }],
    });
    // The same bytes, but for the link, which names a page only in a file
    // that has one.
    expect(alone.text).toContain('link="#page=x"');
    expect(asPage.text).toBe(alone.text);
  });

  it('writes a page for each, links mapped, and reads back the same file', async () => {
    const { file } = await readFile(fixture('page-links.drawio'));
    const written = await toDrawio(file, { themeColors: false });
    expect(written.text).toContain('<diagram id="flow" name="Flow">');
    expect(written.text).toContain('link="data:page/id,flow"');
    expect(written.text).not.toContain('#page=');
    expect(await thereFile(file)).toEqual([]);
    // Written again from what was read, the file is the same text.
    const back = await readFile(written.text);
    expect((await toDrawio(back.file, { themeColors: false })).text).toBe(
      written.text
    );
  });

  it('names an unnamed page by its place and puts the page on warnings', async () => {
    const file: DiagramFile = {
      version: 1,
      pages: [
        { id: 'p', doc: { version: 1, nodes: [], edges: [] } },
        {
          id: 'q',
          doc: {
            version: 1,
            nodes: [{ id: 'n', x: 0, y: 0, meta: { host: 1 } }],
            edges: [],
          },
        },
      ],
    };
    const written = await toDrawio(file);
    expect(written.text).toContain('<diagram id="p" name="Page-1">');
    expect(written.text).toContain('<diagram id="q" name="Page-2">');
    expect(written.warnings.map(w => [w.code, w.page])).toEqual([
      ['dropped', 'q'],
    ]);
  });
});
