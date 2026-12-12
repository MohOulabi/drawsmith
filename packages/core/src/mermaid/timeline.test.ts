import { describe, expect, it } from 'vitest';

import type { DiagramDoc } from '../model/types';
import type { MermaidImported } from './from-mermaid';
import { fromMermaid } from './from-mermaid';
import { expectValidDoc, mermaidFiles } from './test-helpers';
import { toMermaid } from './write/to-mermaid';

function read(body: string, streaming = false): MermaidImported {
  const r = fromMermaid(`timeline\n${body}`, { streaming });
  expectValidDoc(r);
  return r as MermaidImported;
}

const codes = (r: MermaidImported): string[] => r.warnings.map(w => w.code);

/** Each node and group as `id < the group it is in`. */
const tree = (r: MermaidImported): string[] => [
  ...(r.doc.groups ?? []).map(g => `${g.id} < ${g.group ?? ''}`),
  ...r.doc.nodes.map(n => `${n.id} < ${n.group ?? ''}`),
];

/** The label of each node and group. */
const labels = (r: MermaidImported): Record<string, string> =>
  Object.fromEntries(
    [...(r.doc.groups ?? []), ...r.doc.nodes].flatMap(e =>
      e.label === undefined ? [] : [[e.id, e.label]]
    )
  );

const styleOf = (r: MermaidImported, id: string) =>
  [...(r.doc.groups ?? []), ...r.doc.nodes].find(e => e.id === id)?.style;

describe('timelines', () => {
  it('stacks each period with its events under a header in its colour', () => {
    const r = read(
      ['  2002 : LinkedIn', '  2004 : Facebook : Google', '  2010'].join('\n')
    );
    expect(r.type).toBe('timeline');
    const period = (n: number, label: string, color: string) => ({
      id: `period:${n}`,
      group: 'board',
      label,
      style: { header: true, rail: 'dashed', color },
      layout: { name: 'stack' },
    });
    const event = (n: number, label: string, group: string, color: string) => ({
      id: `event:${n}`,
      label,
      shape: 'round',
      w: 160,
      group,
      style: { color },
    });
    expect(r.doc).toEqual({
      version: 1,
      notation: { name: 'mermaid', type: 'timeline' },
      kind: 'free',
      nodes: [
        event(0, 'LinkedIn', 'period:0', 'teal'),
        event(1, 'Facebook', 'period:1', 'indigo'),
        event(2, 'Google', 'period:1', 'indigo'),
      ],
      edges: [],
      groups: [
        {
          id: 'board',
          frame: false,
          style: { rail: 'solid' },
          layout: { name: 'stack', axis: 'across', gap: 32 },
        },
        period(0, '2002', 'teal'),
        period(1, '2004', 'indigo'),
        period(2, '2010', 'amber'),
      ],
    });
    expect(r.warnings).toEqual([]);
  });

  it('stacks sections of periods across and colours by section, under the title', () => {
    const r = read(
      [
        '  title Plan',
        '  section Early',
        '    a : one',
        '    b : two',
        '  section Late',
        '    c : three',
      ].join('\n')
    );
    expect(tree(r)).toEqual([
      'timeline < ',
      'board < timeline',
      'section:0 < board',
      'section:1 < board',
      'period:0 < section:0',
      'period:1 < section:0',
      'period:2 < section:1',
      'title < timeline',
      'event:0 < period:0',
      'event:1 < period:1',
      'event:2 < period:2',
    ]);
    expect(styleOf(r, 'section:0')).toEqual({ header: true, color: 'teal' });
    expect(styleOf(r, 'period:1')).toEqual({
      header: true,
      rail: 'dashed',
      color: 'teal',
    });
    expect(styleOf(r, 'event:1')).toEqual({ color: 'teal' });
    expect(styleOf(r, 'period:2')).toMatchObject({ color: 'indigo' });
    expect(r.doc.nodes[0]).toMatchObject({
      id: 'title',
      label: 'Plan',
      shape: 'text',
    });
  });

  it('puts periods before the first section on the board, ahead of the sections', () => {
    const r = read('  1900 : x\n  section S\n    1950 : y');
    expect(tree(r)).toEqual([
      'board < ',
      'period:0 < board',
      'section:0 < board',
      'period:1 < section:0',
      'event:0 < period:0',
      'event:1 < period:1',
    ]);
    expect(styleOf(r, 'period:0')).toEqual({ header: true, rail: 'dashed' });
    expect(styleOf(r, 'event:0')).toBeUndefined();
  });

  it('adds events on a line of their own to the last period', () => {
    const r = read('  2004 : a\n       : b : c\n  2005 : d');
    expect(tree(r)).toEqual([
      'board < ',
      'period:0 < board',
      'period:1 < board',
      'event:0 < period:0',
      'event:1 < period:0',
      'event:2 < period:0',
      'event:3 < period:1',
    ]);
    expect(labels(r)['event:3']).toBe('d');
  });

  it('skips events that come before any period, with a warning', () => {
    const r = read('  : early\n  2004 : a');
    expect(r.doc.nodes.map(n => n.id)).toEqual(['event:0']);
    expect(r.doc.groups?.map(g => g.id)).toEqual(['board', 'period:0']);
    expect(r.warnings).toMatchObject([
      { code: 'invalid-line', severity: 'warning', line: 2, column: 3 },
    ]);
  });

  it('splits at a colon followed by a blank or the end, so a time stays whole', () => {
    const r = read('  10:30 : Doors open : at 9:15 sharp\n  12:00 :');
    expect(labels(r)).toEqual({
      'period:0': '10:30',
      'event:0': 'Doors open',
      'event:1': 'at 9:15 sharp',
      'period:1': '12:00',
    });
    expect(codes(r)).toEqual([]);
  });

  it('reads a period with a colon and no blank after it whole, with a warning', () => {
    const r = read('  2023 : Beta\n  2024:Launch');
    expect(labels(r)).toEqual({
      'period:0': '2023',
      'event:0': 'Beta',
      'period:1': '2024:Launch',
    });
    expect(r.warnings).toEqual([
      expect.objectContaining({
        code: 'unspaced-colon',
        severity: 'warning',
        line: 3,
        column: 7,
      }),
    ]);
  });

  it('reads the line break tag as a line break', () => {
    const r = read('  2004 : one<br>two<br/>three');
    expect(labels(r)['event:0']).toBe('one\ntwo\nthree');
  });

  it('turns every stack with TD: the board and sections down, the periods across', () => {
    const td = fromMermaid(
      'timeline TD\n  a : b\n  section S\n    c : d'
    ) as MermaidImported;
    const layout = (id: string) =>
      td.doc.groups?.find(g => g.id === id)?.layout;
    expect(layout('board')).toEqual({ name: 'stack', gap: 32 });
    expect(layout('section:0')).toEqual({ name: 'stack' });
    expect(layout('period:0')).toEqual({ name: 'stack', axis: 'across' });
    expect(td.doc.direction).toBeUndefined();
    const lr = fromMermaid('timeline LR\n  a : b') as MermaidImported;
    expect(lr.doc.groups?.[0]?.layout).toMatchObject({ axis: 'across' });
    expect(lr.warnings).toEqual([]);
    const odd = fromMermaid('timeline BT\n  a : b') as MermaidImported;
    expect(odd.warnings.map(w => w.code)).toEqual(['invalid-line']);
  });

  it('leaves out the colours with disableMulticolor and says nothing of it', () => {
    const r = fromMermaid(
      '---\nconfig:\n  timeline:\n    disableMulticolor: true\n---\ntimeline\n  section A\n    a : b'
    ) as MermaidImported;
    expect(r.doc.nodes.every(n => n.style === undefined)).toBe(true);
    expect(r.doc.groups?.every(g => g.style?.color === undefined)).toBe(true);
    expect(codes(r)).toEqual([]);
  });

  it('uses the front matter title when there is no title line', () => {
    const r = fromMermaid(
      '---\ntitle: From front matter\n---\ntimeline\n  a : b'
    ) as MermaidImported;
    expect(r.doc.nodes[0]).toMatchObject({
      id: 'title',
      label: 'From front matter',
    });
  });

  it('keeps an element whose period or section the text keeps changing', () => {
    // Ids already given never change meaning as text arrives.
    const a = read('  a : x\n  b : y', true);
    const b = read('  a : x\n  b : y\n  section S\n    c : z', true);
    for (const n of [...a.doc.nodes, ...(a.doc.groups ?? [])])
      expect(labels(b)[n.id]).toBe(n.label);
    for (const n of a.doc.nodes)
      expect(b.doc.nodes.find(m => m.id === n.id)?.group).toBe(n.group);
  });

  it('holds back an unfinished last line while streaming', () => {
    const r = read('  a : one\n  b : tw', true);
    expect(Object.values(labels(r))).toEqual(['a', 'one']);
  });

  it('draws nothing for a header alone', () => {
    const r = read('');
    expect(r.doc.nodes).toEqual([]);
    expect(r.doc.groups).toBeUndefined();
  });
});

describe('timelines written back', () => {
  const again = (doc: DiagramDoc): DiagramDoc => {
    const w = toMermaid(doc, { type: 'timeline' });
    const r = fromMermaid(w.text);
    return expectValidDoc(r);
  };

  it.each(mermaidFiles('timeline'))('%s reads back the same', (_, text) => {
    const first = expectValidDoc(fromMermaid(text));
    const written = toMermaid(first, { type: 'timeline' });
    expect(written.warnings).toEqual([]);
    expect(written.type).toBe('timeline');
    expect(expectValidDoc(fromMermaid(written.text))).toEqual(first);
  });

  it('is written as a timeline without being told, when the import made it', () => {
    const first = expectValidDoc(fromMermaid('timeline\n  a : b'));
    expect(toMermaid(first).type).toBe('timeline');
    // A document that does not say where it was read from is known by its
    // form.
    const { notation: _, ...plain } = first;
    expect(toMermaid(plain).type).toBe('timeline');
    const titled = expectValidDoc(
      fromMermaid('timeline\n  title T\n  a : b\n  section S\n    c : d')
    );
    const { notation: __, ...bare } = titled;
    expect(toMermaid(bare).type).toBe('timeline');
    // A line, or a board with no rail, needs the type named.
    const lined: DiagramDoc = {
      ...plain,
      nodes: [...plain.nodes, { id: 'x', group: 'period:0', shape: 'round' }],
      edges: [{ id: 'l', from: 'event:0', to: 'x' }],
    };
    expect(toMermaid(lined).type).toBe('flowchart');
    const railless: DiagramDoc = {
      ...plain,
      groups: plain.groups?.map(g =>
        g.id === 'board' ? { ...g, style: {} } : g
      ),
    };
    expect(toMermaid(railless).type).toBe('flowchart');
    expect(toMermaid(lined, { type: 'timeline' }).type).toBe('timeline');
  });

  it('writes sections, periods and events in order', () => {
    const first = expectValidDoc(
      fromMermaid(
        'timeline TD\n title T\n 1 : a\n section S\n  2 : b : c\n  3\n'
      )
    );
    expect(toMermaid(first, { type: 'timeline' }).text).toBe(
      [
        'timeline TD',
        '  title T',
        '  1 : a',
        '  section S',
        '    2 : b : c',
        '    3',
        '',
      ].join('\n')
    );
  });

  it('writes events in the order their period stacks them', () => {
    const first = expectValidDoc(fromMermaid('timeline\n  1 : a : b : c'));
    const moved: DiagramDoc = {
      ...first,
      nodes: [
        first.nodes[2],
        first.nodes[0],
        first.nodes[1],
      ] as DiagramDoc['nodes'],
    };
    const w = toMermaid(moved, { type: 'timeline' });
    expect(w.text).toBe('timeline\n  1 : c : a : b\n');
    expect(w.warnings.map(x => x.code)).toEqual(['not-reimported']);
  });

  it('writes a document with no colours as disableMulticolor', () => {
    const doc: DiagramDoc = {
      version: 1,
      nodes: [{ id: 'event:0', label: 'x', group: 'period:0' }],
      edges: [],
      groups: [
        {
          id: 'board',
          frame: false,
          layout: { name: 'stack', axis: 'across' },
        },
        { id: 'period:0', label: '2020', group: 'board' },
      ],
    };
    const w = toMermaid(doc, { type: 'timeline' });
    expect(w.text.startsWith('---\nconfig:')).toBe(true);
    const back = again(doc);
    expect(back.nodes.every(n => n.style === undefined)).toBe(true);
    expect(back.groups?.every(g => g.style?.color === undefined)).toBe(true);
  });

  it('keeps a colon, a keyword and a line break in text', () => {
    const first = expectValidDoc(fromMermaid('timeline\n  a : b'));
    const doc: DiagramDoc = {
      ...first,
      nodes: first.nodes.map(n => ({ ...n, label: 'note: this\nand 10:30' })),
      groups: first.groups?.map(g =>
        g.id === 'period:0' ? { ...g, label: 'title page' } : g
      ),
    };
    const back = again(doc);
    expect(back.groups?.[1]?.label).toBe('title page');
    expect(back.nodes.map(n => n.label)).toEqual(['note: this\nand 10:30']);
  });

  it('writes what a period holds at any depth as its events, and says what is lost', () => {
    const first = expectValidDoc(fromMermaid('timeline\n  P : A'));
    const doc: DiagramDoc = {
      ...first,
      nodes: [
        ...first.nodes,
        { id: 'b', label: 'B', group: 'inner', shape: 'round' },
      ],
      edges: [{ id: '1', from: 'event:0', to: 'b' }],
      groups: [...(first.groups ?? []), { id: 'inner', group: 'period:0' }],
    };
    const w = toMermaid(doc, { type: 'timeline' });
    expect(w.text).toBe('timeline\n  P : A : B\n');
    expect(w.warnings.map(x => x.code)).toContain('not-reimported');
  });
});
