import { describe, expect, it } from 'vitest';

import type { DiagramDoc } from '../model/types';
import type { MermaidImported } from './from-mermaid';
import { fromMermaid } from './from-mermaid';
import { BOARD_GAP, BOARD_ID, SCORE_COLOURS } from './headings';
import { expectValidDoc, mermaidFiles } from './test-helpers';
import * as written from './write/outline';
import { toMermaid } from './write/to-mermaid';

function read(body: string, streaming = false): MermaidImported {
  const r = fromMermaid(`journey\n${body}`, { streaming });
  expectValidDoc(r);
  return r as MermaidImported;
}

const labels = (r: MermaidImported): Record<string, string> =>
  Object.fromEntries(r.doc.nodes.map(n => [n.id, n.label ?? '']));

/** Each node and group as `id < the group it is in`. */
const tree = (r: MermaidImported): string[] => [
  ...(r.doc.groups ?? []).map(g => `${g.id} < ${g.group ?? ''}`),
  ...r.doc.nodes.map(n => `${n.id} < ${n.group ?? ''}`),
];

const colour = (r: MermaidImported, id: string): string | undefined =>
  r.doc.nodes.find(n => n.id === id)?.style?.color;

describe('user journeys', () => {
  it('reads stages of cards with the score and the actors, under the title', () => {
    const r = read(
      [
        '  title My working day',
        '  section Go to work',
        '    Make tea: 5: Me',
        '    Do work: 1: Me, Cat',
      ].join('\n')
    );
    expect(r.type).toBe('journey');
    expect(r.doc).toEqual({
      version: 1,
      notation: { name: 'mermaid', type: 'journey' },
      kind: 'free',
      nodes: [
        {
          id: 'title',
          label: 'My working day',
          shape: 'text',
          style: { fontWeight: 600, fontSize: 20 },
          group: 'journey',
        },
        {
          id: 'task:0',
          label: 'Make tea\n5/5\nMe',
          shape: 'rect',
          group: 'section:0',
          style: { color: 'emerald' },
        },
        {
          id: 'task:1',
          label: 'Do work\n1/5\nMe, Cat',
          shape: 'rect',
          group: 'section:0',
          style: { color: 'rose' },
        },
      ],
      edges: [],
      groups: [
        { id: 'journey', frame: false, layout: { name: 'stack' } },
        {
          id: 'board',
          group: 'journey',
          frame: false,
          layout: { name: 'stack', axis: 'across', gap: 32 },
        },
        {
          id: 'section:0',
          group: 'board',
          label: 'Go to work',
          style: { header: true },
          layout: { name: 'stack', axis: 'across' },
        },
      ],
    });
    expect(r.warnings).toEqual([]);
  });

  it('colours each score from the palette rose to its emerald', () => {
    const r = read('  a: 1\n  b: 2\n  c: 3\n  d: 4\n  e: 5');
    expect(
      ['task:0', 'task:1', 'task:2', 'task:3', 'task:4'].map(id =>
        colour(r, id)
      )
    ).toEqual(['rose', 'amber', 'sky', 'teal', 'emerald']);
  });

  it('puts tasks before the first section in a stage with no title', () => {
    const r = read('  a: 3\n  section S\n    b: 4');
    expect(tree(r)).toEqual([
      'board < ',
      'section:0 < board',
      'section:1 < board',
      'task:0 < section:0',
      'task:1 < section:1',
    ]);
    expect(r.doc.groups?.[1]?.label).toBeUndefined();
    expect(r.doc.groups?.[2]?.label).toBe('S');
  });

  it('leaves the actors and the score line out when there are none', () => {
    const r = read('  Only a score: 4\n  Colons in the actors: 2: A: B, C');
    expect(labels(r)).toEqual({
      'task:0': 'Only a score\n4/5',
      'task:1': 'Colons in the actors\n2/5\nA: B, C',
    });
  });

  it('warns of a score that is missing, not whole or outside 1 to 5, and keeps the task', () => {
    const r = read(
      [
        '  none',
        '  empty: : Me',
        '  words: high: Me',
        '  big: 9',
        '  zero: 0',
        '  half: 3.5',
        '  fine: 3',
      ].join('\n')
    );
    expect(labels(r)).toEqual({
      'task:0': 'none',
      'task:1': 'empty\n?\nMe',
      'task:2': 'words\nhigh\nMe',
      'task:3': 'big\n9',
      'task:4': 'zero\n0',
      'task:5': 'half\n3.5',
      'task:6': 'fine\n3/5',
    });
    expect(r.doc.nodes.map(n => n.style?.color)).toEqual([
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      'sky',
    ]);
    expect(r.warnings).toMatchObject([
      { code: 'invalid-value', severity: 'warning', line: 2, column: 3 },
      { code: 'invalid-value', line: 3, column: 3 },
      { code: 'invalid-value', line: 4, column: 10 },
      { code: 'invalid-value', line: 5, column: 8 },
      { code: 'invalid-value', line: 6, column: 9 },
      { code: 'invalid-value', line: 7, column: 9 },
    ]);
    expect(r.warnings[3]?.message).toContain('outside 1 to 5');
    expect(r.warnings[2]?.message).toContain('not a whole number');
  });

  it('skips a line with no task name, with a warning', () => {
    const r = read('  : 3: Me\n  a: 3');
    expect(r.doc.nodes.map(n => n.id)).toEqual(['task:0']);
    expect(r.warnings).toMatchObject([
      { code: 'invalid-line', severity: 'warning', line: 2, column: 3 },
    ]);
  });

  it('reads a line break in a task as a blank, with a note', () => {
    const r = read('  one<br>two: 3: Me');
    expect(labels(r)['task:0']).toBe('one two\n3/5\nMe');
    expect(r.warnings.map(w => w.code)).toEqual(['formatting-dropped']);
  });

  it('uses the front matter title and notes the rest', () => {
    const r = fromMermaid(
      '---\ntitle: From front matter\nconfig:\n  theme: dark\n---\njourney\n  a: 3'
    ) as MermaidImported;
    expect(r.doc.nodes[0]).toMatchObject({
      id: 'title',
      label: 'From front matter',
    });
    expect(r.warnings.map(w => w.code)).toEqual(['ignored-config']);
  });

  it('warns of text after the header and of accessibility text', () => {
    const r = fromMermaid(
      'journey LR\n  accTitle: x\n  a: 3'
    ) as MermaidImported;
    expect(r.warnings.map(w => w.code)).toEqual([
      'invalid-line',
      'unsupported-feature',
    ]);
  });

  it('keeps ids and cards as text arrives', () => {
    const a = read('  a: 3: Me\n  b: 4', true);
    const b = read('  a: 3: Me\n  b: 4\n  section S\n    c: 5', true);
    for (const n of a.doc.nodes)
      expect(b.doc.nodes.find(m => m.id === n.id)?.label).toBe(n.label);
  });

  it('holds back an unfinished last line while streaming', () => {
    const r = read('  a: 3: Me\n  b: 4: Yo', true);
    expect(r.doc.nodes.map(n => n.id)).toEqual(['task:0']);
  });

  it('draws nothing for a header alone', () => {
    expect(read('').doc.nodes).toEqual([]);
  });
});

describe('the reader and the writer', () => {
  it('agree on the board and the colours of the scores', () => {
    expect(written.BOARD_ID).toBe(BOARD_ID);
    expect(written.BOARD_GAP).toBe(BOARD_GAP);
    expect(written.SCORE_COLOURS).toEqual(SCORE_COLOURS);
  });
});

describe('user journeys written back', () => {
  it.each(mermaidFiles('journey'))('%s reads back the same', (_, text) => {
    const first = expectValidDoc(fromMermaid(text));
    const written = toMermaid(first, { type: 'journey' });
    expect(written.type).toBe('journey');
    expect(expectValidDoc(fromMermaid(written.text))).toEqual(first);
  });

  it.each(mermaidFiles('journey').filter(([p]) => !p.includes('messy')))(
    '%s is written with nothing lost',
    (_, text) => {
      const first = expectValidDoc(fromMermaid(text));
      expect(toMermaid(first, { type: 'journey' }).warnings).toEqual([]);
    }
  );

  it('is written as a journey without being told, when the import made it', () => {
    const first = expectValidDoc(fromMermaid('journey\n  section S\n    a: 3'));
    expect(toMermaid(first).type).toBe('journey');
    // The form alone does not say so.
    const { notation: _, ...plain } = first;
    expect(toMermaid(plain).type).toBe('flowchart');
  });

  it('writes the title, sections and tasks in order', () => {
    const first = expectValidDoc(
      fromMermaid(
        'journey\n title T\n x: 2\n section S\n  a: 5: Me, Cat\n  b: 1\n section U\n  c: 3: Me\n'
      )
    );
    expect(toMermaid(first, { type: 'journey' }).text).toBe(
      [
        'journey',
        '  title T',
        '  x: 2',
        '  section S',
        '    a: 5: Me, Cat',
        '    b: 1',
        '  section U',
        '    c: 3: Me',
        '',
      ].join('\n')
    );
  });

  it('keeps a colon, a semicolon, a hash and a keyword in text', () => {
    const first = expectValidDoc(fromMermaid('journey\n  section S\n    a: 4'));
    const doc: DiagramDoc = {
      ...first,
      nodes: first.nodes.map(n => ({
        ...n,
        label: 'title page: 10:30; #1\n4/5\nMe: here',
      })),
      groups: first.groups?.map(g =>
        g.id === 'section:0' ? { ...g, label: 'section: one' } : g
      ),
    };
    const back = expectValidDoc(
      fromMermaid(toMermaid(doc, { type: 'journey' }).text)
    );
    expect(back.groups?.[1]?.label).toBe('section: one');
    expect(back.nodes.map(n => n.label)).toEqual([
      'title page: 10:30; #1\n4/5\nMe: here',
    ]);
  });

  it('writes what a stage holds at any depth as its tasks, and says what is lost', () => {
    const first = expectValidDoc(
      fromMermaid('journey\n  section S\n    A: 3\n    B: 4')
    );
    const doc: DiagramDoc = {
      ...first,
      nodes: [
        ...first.nodes,
        { id: 'c', label: 'C\n4/5', shape: 'rect', group: 'inner' },
      ],
      edges: [{ id: '1', from: 'task:0', to: 'task:1' }],
      groups: [...(first.groups ?? []), { id: 'inner', group: 'section:0' }],
    };
    const w = toMermaid(doc, { type: 'journey' });
    expect(w.text).toBe('journey\n  section S\n    A: 3\n    B: 4\n    C: 4\n');
    expect(w.warnings.map(x => x.code)).toContain('dropped');
  });

  it('says that a card without a score from 1 to 5 is written as it stands', () => {
    const first = expectValidDoc(fromMermaid('journey\n  a: high: Me\n  b'));
    const w = toMermaid(first, { type: 'journey' });
    expect(w.text).toBe('journey\n  a: high: Me\n  b:\n');
    expect(w.warnings.map(x => x.code)).toEqual(['approximate']);
  });

  it('says that a card coloured against its score takes the score colour back', () => {
    const doc = expectValidDoc(fromMermaid('journey\n  a: 5: Me'));
    const w = toMermaid(
      {
        ...doc,
        nodes: doc.nodes.map(n => ({
          ...n,
          style: { color: 'rose' as const },
        })),
      },
      { type: 'journey' }
    );
    expect(w.warnings.map(x => x.code)).toEqual(['approximate']);
  });
});

describe('user journeys with other headings and prose', () => {
  it('reads the messy corpus reply and says what it skipped', () => {
    const [, text] = mermaidFiles('journey').find(([p]) =>
      p.endsWith('messy-reply-with-prose.mmd')
    ) as [string, string];
    const r = fromMermaid(text) as MermaidImported;
    expect(
      r.warnings.filter(w => w.severity === 'warning').map(w => w.code)
    ).toEqual([
      'invalid-line',
      'invalid-value',
      'invalid-value',
      'invalid-value',
      'invalid-value',
      'invalid-value',
      'invalid-value',
    ]);
  });
});
