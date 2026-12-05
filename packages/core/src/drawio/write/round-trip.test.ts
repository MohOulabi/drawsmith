/**
 * There and back: a document written as a draw.io file and read again
 * gives back what the tables can say, element by element, and each thing
 * that does not come back is named by a warning, the writer's or the
 * reader's.
 */
import { describe, expect, it } from 'vitest';
import { fromMermaid } from '../../mermaid';
import { CORPUS, mermaidFiles } from '../../mermaid/test-helpers';
import type { DiagramDoc } from '../../model/types';
import { listFiles, readText } from '../../schema/test-files';
import { sequenceFree } from '../../svg/test-docs';
import { type DrawioImported, fromDrawio } from '..';
import { toDrawio } from '.';
import { there } from './test-helpers';

const jsonFiles = listFiles(`${CORPUS}/json`, '.json').map(
  f => [f.slice(CORPUS.length + 1), f] as const
);

const MERMAID_FOLDERS = [
  'flowchart',
  'sequence',
  'class',
  'er',
  'state',
  'mindmap',
  'architecture',
  'requirement',
  'timeline',
  'c4',
  'journey',
  'kanban',
  'messy',
];

describe('a document there and back', { timeout: 120_000 }, () => {
  it.each(jsonFiles)('%s', async (_name, file) => {
    const doc = JSON.parse(readText(file)) as DiagramDoc;
    expect(await there(doc)).toEqual([]);
  });

  it.each(MERMAID_FOLDERS)('the Mermaid corpus under %s', async folder => {
    const failures: string[] = [];
    for (const [name, text] of mermaidFiles(folder)) {
      const read = fromMermaid(text);
      if (read.status !== 'ok') continue;
      for (const d of await there(read.doc)) failures.push(`${name}: ${d}`);
    }
    expect(failures).toEqual([]);
  });

  it('keeps shadows, opacity and node padding', async () => {
    const doc: DiagramDoc = {
      version: 1,
      groups: [
        {
          id: 'f',
          label: 'Frame',
          style: { shadow: 'high', opacity: 0.8 },
        },
      ],
      nodes: [
        {
          id: 'a',
          label: 'Faded',
          group: 'f',
          style: { shadow: 'low', opacity: 0.35, padding: 12 },
        },
        {
          id: 'b',
          label: 'Sides',
          group: 'f',
          style: { padding: { t: 4, l: 20 } },
        },
        {
          id: 'c',
          label: 'Box',
          compartments: [['+ id']],
          style: { shadow: 'low', opacity: 0.5 },
        },
      ],
      edges: [
        { id: 'ab', from: 'a', to: 'b', style: { opacity: 0.5 } },
        { id: 'bc', from: 'b', to: 'c' },
      ],
    };
    expect(await there(doc)).toEqual([]);
    const back = (await fromDrawio(
      (
        await toDrawio(doc, { themeColors: false })
      ).text
    )) as DrawioImported;
    expect(back.warnings.filter(w => w.code === 'style-dropped')).toEqual([]);
  });

  it('writes a sequence diagram spaced by hand where it is drawn, and says nothing of its spacing', async () => {
    const doc = sequenceFree().doc;
    expect(await there(doc)).toEqual([]);
    const plain: DiagramDoc = {
      ...doc,
      nodes: doc.nodes.map(({ room: _r, drop: _d, ...n }) => n),
      edges: doc.edges.map(({ room: _r, ...e }) => e),
    };
    const said = async (d: DiagramDoc) =>
      (await toDrawio(d, { themeColors: false })).warnings;
    expect(await said(doc)).toEqual(await said(plain));
  });

  it('names what it writes as the nearest in a sequence diagram, and the reader names what it reads as the nearest', async () => {
    const read = fromMermaid(
      'sequenceDiagram\n  Alice->>Bob: Hi\n  Bob-->>Alice: Hello\n'
    );
    if (read.status !== 'ok') throw new Error('not read');
    const written = await toDrawio(read.doc);
    expect(written.warnings.map(w => w.code)).toEqual(['approximate']);
    const back = (await fromDrawio(written.text)) as DrawioImported;
    expect(back.warnings.map(w => w.code)).toEqual(
      expect.arrayContaining(['approximate-shape', 'connection-point-dropped'])
    );
  });
});
