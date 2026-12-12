import { describe, expect, it } from 'vitest';

import type { DiagramFile } from '../file/types';
import type { DiagramDoc, DiagramNode } from '../model/types';
import { validateFile } from '../schema/validate-file';
import {
  type DrawioFileImported,
  type DrawioImported,
  fromDrawio,
  fromDrawioFile,
} from '.';
import { fixture } from './test-helpers';
import { toDrawio } from './write';
import { thereFile } from './write/test-helpers';

async function readFile(text: string): Promise<DrawioFileImported> {
  const result = await fromDrawioFile(text);
  if (result.status !== 'ok') throw new Error(result.status);
  return result;
}

function nodeOf(doc: DiagramDoc | undefined, id: string): DiagramNode {
  const found = doc?.nodes.find(n => n.id === id);
  if (!found) throw new Error(`no node ${id}`);
  return found;
}

function runLinks(n: { labelRuns?: { link?: string }[] }): string[] {
  return (n.labelRuns ?? []).flatMap(r => (r.link ? [r.link] : []));
}

describe('links in a label read whole', () => {
  it('gives a node the one link its label holds, to a page or a URL', async () => {
    const { file, warnings } = await readFile(fixture('label-links.drawio'));
    const home = file.pages[0]?.doc;
    const details = file.pages[1]?.doc;
    const toPage = nodeOf(home, 'to-page');
    expect(toPage.link).toBe('#page=details');
    expect(toPage.label).toBe('Go to the details');
    // The node's link covers the words, so they keep no link of their own.
    expect(toPage.labelRuns).toBeUndefined();
    expect(nodeOf(home, 'to-url').link).toBe('https://example.com/guide');
    expect(nodeOf(details, 'back').link).toBe('#page=home');
    // One link written twice is one link.
    const twice = nodeOf(home, 'same-twice');
    expect(twice.link).toBe('https://example.com/a');
    expect(runLinks(twice)).toEqual([]);
    expect(twice.labelRuns?.some(r => r.fontWeight === 700)).toBe(true);
    for (const id of ['to-page', 'to-url', 'same-twice', 'back'])
      expect(warnings.filter(w => w.id === id)).toEqual([]);
    expect(validateFile(file).ok).toBe(true);
  });

  it('keeps the first of several links and says the rest were not', async () => {
    const { file, warnings } = await readFile(fixture('label-links.drawio'));
    const home = file.pages[0]?.doc;
    const two = nodeOf(home, 'two-links');
    expect(two.link).toBe('#page=details');
    expect(runLinks(two)).toEqual(['https://example.com/site']);
    expect(warnings.filter(w => w.id === 'two-links')).toEqual([
      expect.objectContaining({
        code: 'extra-links',
        severity: 'info',
        count: 2,
        page: 'Home',
        pageId: 'home',
      }),
    ]);
  });

  it('keeps a cell its own link before one in its label', async () => {
    const { file, warnings } = await readFile(fixture('label-links.drawio'));
    const own = nodeOf(file.pages[0]?.doc, 'own-and-label');
    expect(own.link).toBe('https://example.com/own');
    expect(runLinks(own)).toEqual(['#page=details']);
    expect(warnings.filter(w => w.id === 'own-and-label')).toEqual([
      expect.objectContaining({ code: 'extra-links', count: 2 }),
    ]);
  });

  it('maps a link in a line label on its words, a line having no link', async () => {
    const { file, warnings } = await readFile(fixture('label-links.drawio'));
    const line = file.pages[0]?.doc.edges.find(e => e.id === 'line');
    expect(line?.label).toBe('see more');
    expect(runLinks(line ?? {})).toEqual(['#page=details']);
    expect(warnings.filter(w => w.id === 'line')).toEqual([]);
  });

  it('leaves out a link to no page and one that is not safe, as a cell link', async () => {
    const { file, warnings } = await readFile(fixture('label-links.drawio'));
    const details = file.pages[1]?.doc;
    const missing = nodeOf(details, 'missing');
    expect(missing.link).toBeUndefined();
    expect(missing.labelRuns).toBeUndefined();
    const unsafe = nodeOf(details, 'unsafe');
    expect(unsafe.link).toBe('https://example.com/help');
    expect(unsafe.labelRuns).toBeUndefined();
    expect(
      warnings
        .filter(w => w.page === 'Details')
        .map(w => [w.code, w.id, w.message.includes('label')])
    ).toEqual([
      ['unsafe-link', 'missing', true],
      ['unsafe-link', 'unsafe', true],
    ]);
  });
});

describe('links in a label read from one page', () => {
  it('leaves a link to another page out and says to read the file whole', async () => {
    const result = (await fromDrawio(
      fixture('label-links.drawio')
    )) as DrawioImported;
    const toPage = nodeOf(result.doc, 'to-page');
    expect(toPage.link).toBeUndefined();
    expect(toPage.labelRuns).toBeUndefined();
    const warning = result.warnings.find(w => w.id === 'to-page');
    expect(warning?.code).toBe('unsafe-link');
    expect(warning?.message).toContain('fromDrawioFile');
    // With the page link gone, the other link is the only one.
    const two = nodeOf(result.doc, 'two-links');
    expect(two.link).toBe('https://example.com/site');
    expect(result.warnings.filter(w => w.id === 'two-links')).toEqual([
      expect.objectContaining({ code: 'unsafe-link' }),
    ]);
  });
});

describe('links written back', () => {
  it('reads back the file it writes, page links in labels included', async () => {
    const { file } = await readFile(fixture('label-links.drawio'));
    const written = await toDrawio(file, { themeColors: false });
    expect(written.text).not.toContain('#page=');
    expect(written.text).toContain('link="data:page/id,details"');
    expect(written.text).toContain('href=&quot;data:page/id,details&quot;');
    const back = await readFile(written.text);
    expect((await toDrawio(back.file, { themeColors: false })).text).toBe(
      written.text
    );
    for (const [i, page] of back.file.pages.entries())
      expect(
        page.doc.nodes.map(n => [n.id, n.link, runLinks(n)]),
        `page ${i}`
      ).toEqual(file.pages[i]?.doc.nodes.map(n => [n.id, n.link, runLinks(n)]));
  });

  it('holds node links and links on words there and back', async () => {
    const file: DiagramFile = {
      version: 1,
      pages: [
        {
          id: 'one',
          doc: {
            version: 1,
            nodes: [
              { id: 'a', label: 'A', x: 0, y: 0, link: '#page=two' },
              {
                id: 'b',
                label: 'go back',
                x: 200,
                y: 0,
                link: 'https://example.com/b',
                labelRuns: [
                  { text: 'go ' },
                  { text: 'back', link: '#page=one' },
                ],
              },
            ],
            edges: [],
          },
        },
        { id: 'two', doc: { version: 1, nodes: [], edges: [] } },
      ],
    };
    expect(await thereFile(file)).toEqual([]);
  });

  it('reads the one link on the words of a node with none as the node link', async () => {
    const written = await toDrawio(
      {
        version: 1,
        nodes: [
          {
            id: 'a',
            label: 'see more',
            x: 0,
            y: 0,
            labelRuns: [
              { text: 'see ' },
              { text: 'more', link: 'https://example.com' },
            ],
          },
        ],
        edges: [],
      },
      { themeColors: false }
    );
    const back = (await fromDrawio(written.text)) as DrawioImported;
    expect(nodeOf(back.doc, 'a')).toMatchObject({
      label: 'see more',
      link: 'https://example.com',
    });
    expect(nodeOf(back.doc, 'a').labelRuns).toBeUndefined();
  });
});
