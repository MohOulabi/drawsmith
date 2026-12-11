import { describe, expect, it } from 'vitest';

import { pure } from '../commands/test-commands';
import { addChild, addSibling } from '../commands/tree';
import { editingOf } from '../model/editing';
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

/** Each edge as `from > to`. */
const links = (r: MermaidImported): string[] =>
  r.doc.edges.map(e => `${e.from} > ${e.to}`);

const labels = (r: MermaidImported): Record<string, string> =>
  Object.fromEntries(r.doc.nodes.map(n => [n.id, n.label ?? '']));

describe('timelines', () => {
  it('chains each period with its events and gives each period its colour', () => {
    const r = read(
      ['  2002 : LinkedIn', '  2004 : Facebook : Google', '  2010'].join('\n')
    );
    expect(r.type).toBe('timeline');
    expect(r.doc).toEqual({
      version: 1,
      notation: { name: 'mermaid', type: 'timeline' },
      kind: 'free',
      layout: 'tree',
      nodes: [
        {
          id: 'period:0',
          label: '2002',
          shape: 'rect',
          style: { color: 'teal' },
        },
        {
          id: 'event:0',
          label: 'LinkedIn',
          shape: 'round',
          style: { color: 'teal' },
        },
        {
          id: 'period:1',
          label: '2004',
          shape: 'rect',
          style: { color: 'indigo' },
        },
        {
          id: 'event:1',
          label: 'Facebook',
          shape: 'round',
          style: { color: 'indigo' },
        },
        {
          id: 'event:2',
          label: 'Google',
          shape: 'round',
          style: { color: 'indigo' },
        },
        {
          id: 'period:2',
          label: '2010',
          shape: 'rect',
          style: { color: 'amber' },
        },
      ],
      edges: [
        {
          id: 'link:event:0',
          from: 'period:0',
          to: 'event:0',
          toHead: 'none',
          dash: true,
        },
        {
          id: 'link:event:1',
          from: 'period:1',
          to: 'event:1',
          toHead: 'none',
          dash: true,
        },
        {
          id: 'link:event:2',
          from: 'event:1',
          to: 'event:2',
          toHead: 'none',
          dash: true,
        },
      ],
    });
    expect(r.warnings).toEqual([]);
  });

  it('puts sections over their periods and colours by section', () => {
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
    expect(links(r)).toEqual([
      'section:0 > period:0',
      'period:0 > event:0',
      'section:0 > period:1',
      'period:1 > event:1',
      'section:1 > period:2',
      'period:2 > event:2',
    ]);
    const colour = (id: string) => r.doc.nodes.find(n => n.id === id)?.style;
    expect(colour('section:0')).toEqual({ color: 'teal' });
    expect(colour('event:1')).toEqual({ color: 'teal' });
    expect(colour('period:2')).toEqual({ color: 'indigo' });
    expect(r.doc.nodes[0]).toMatchObject({
      id: 'title',
      label: 'Plan',
      shape: 'text',
    });
  });

  it('leaves periods before the first section as roots of their own, ahead of the sections', () => {
    const r = read('  1900 : x\n  section S\n    1950 : y');
    expect(links(r)).toEqual([
      'period:0 > event:0',
      'section:0 > period:1',
      'period:1 > event:1',
    ]);
    expect(r.doc.nodes.map(n => n.id)).toEqual([
      'period:0',
      'event:0',
      'section:0',
      'period:1',
      'event:1',
    ]);
    expect(r.doc.nodes.find(n => n.id === 'period:0')?.style).toBeUndefined();
  });

  it('adds events on a line of their own to the last period', () => {
    const r = read('  2004 : a\n       : b : c\n  2005 : d');
    expect(links(r)).toEqual([
      'period:0 > event:0',
      'event:0 > event:1',
      'event:1 > event:2',
      'period:1 > event:3',
    ]);
    expect(labels(r)['event:3']).toBe('d');
  });

  it('skips events that come before any period, with a warning', () => {
    const r = read('  : early\n  2004 : a');
    expect(r.doc.nodes.map(n => n.id)).toEqual(['period:0', 'event:0']);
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

  it('turns TD into a left to right tree and LR into the default', () => {
    const td = fromMermaid('timeline TD\n  a : b') as MermaidImported;
    expect(td.doc.direction).toBe('LR');
    const lr = fromMermaid('timeline LR\n  a : b') as MermaidImported;
    expect(lr.doc.direction).toBeUndefined();
    expect(lr.warnings).toEqual([]);
    const odd = fromMermaid('timeline BT\n  a : b') as MermaidImported;
    expect(odd.warnings.map(w => w.code)).toEqual(['invalid-line']);
  });

  it('leaves out the colours with disableMulticolor and says nothing of it', () => {
    const r = fromMermaid(
      '---\nconfig:\n  timeline:\n    disableMulticolor: true\n---\ntimeline\n  section A\n    a : b'
    ) as MermaidImported;
    expect(r.doc.nodes.every(n => n.style === undefined)).toBe(true);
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

  it('keeps a node whose period or section the text keeps changing', () => {
    // Ids already given never change meaning as text arrives.
    const a = read('  a : x\n  b : y', true);
    const b = read('  a : x\n  b : y\n  section S\n    c : z', true);
    for (const n of a.doc.nodes)
      expect(b.doc.nodes.find(m => m.id === n.id)?.label).toBe(n.label);
    for (const e of a.doc.edges)
      expect(b.doc.edges.find(f => f.id === e.id)).toMatchObject({
        from: e.from,
        to: e.to,
      });
  });

  it('holds back an unfinished last line while streaming', () => {
    const r = read('  a : one\n  b : tw', true);
    expect(r.doc.nodes.map(n => n.label)).toEqual(['a', 'one']);
  });

  it('draws nothing for a header alone', () => {
    const r = read('');
    expect(r.doc.nodes).toEqual([]);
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
    // Another form of tree needs the type named.
    const other: DiagramDoc = {
      ...plain,
      edges: first.edges.map(e => ({ ...e, dash: false })),
    };
    expect(toMermaid(other).type).toBe('flowchart');
    expect(toMermaid(other, { type: 'timeline' }).type).toBe('timeline');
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

  it('writes a document with no colours as disableMulticolor', () => {
    const doc: DiagramDoc = {
      version: 1,
      layout: 'tree',
      nodes: [
        { id: 'period:0', label: '2020', shape: 'rect' },
        { id: 'event:0', label: 'x' },
      ],
      edges: [{ id: 'l', from: 'period:0', to: 'event:0', toHead: 'none' }],
    };
    const w = toMermaid(doc, { type: 'timeline' });
    expect(w.text.startsWith('---\nconfig:')).toBe(true);
    expect(again(doc).nodes.every(n => n.style === undefined)).toBe(true);
  });

  it('keeps a colon, a keyword and a line break in text', () => {
    const doc: DiagramDoc = {
      version: 1,
      layout: 'tree',
      nodes: [
        {
          id: 'period:0',
          label: 'title page',
          shape: 'rect',
          style: { color: 'teal' },
        },
        {
          id: 'event:0',
          label: 'note: this\nand 10:30',
          shape: 'round',
          style: { color: 'teal' },
        },
      ],
      edges: [{ id: 'l', from: 'period:0', to: 'event:0', toHead: 'none' }],
    };
    const back = again(doc);
    expect(back.nodes.map(n => n.label)).toEqual([
      'title page',
      'note: this\nand 10:30',
    ]);
  });

  it('writes a period with branching events as one line, and says what is lost', () => {
    const doc: DiagramDoc = {
      version: 1,
      layout: 'tree',
      nodes: [
        { id: 'p', label: 'P', shape: 'rect', style: { color: 'teal' } },
        { id: 'a', label: 'A', style: { color: 'teal' } },
        { id: 'b', label: 'B', style: { color: 'teal' } },
      ],
      edges: [
        { id: '1', from: 'p', to: 'a', toHead: 'none' },
        { id: '2', from: 'p', to: 'b', toHead: 'none' },
        { id: '3', from: 'a', to: 'b', toHead: 'solid' },
      ],
    };
    const w = toMermaid(doc, { type: 'timeline' });
    expect(w.text).toBe('timeline\n  P : A : B\n');
    expect(w.warnings.map(x => x.code)).toContain('skipped');
    expect(w.warnings.map(x => x.code)).toContain('not-reimported');
  });
});

describe('timelines edited as trees', () => {
  const doc = expectValidDoc(
    fromMermaid('timeline\n  section S\n    2020 : first\n    2021 : second')
  );

  it('is edited as a tree whose layout places everything', () => {
    expect(editingOf(doc, null)).toMatchObject({ byPosition: true });
  });

  it('adds an event under a period and a period beside one, in the same colour', () => {
    const event = pure(doc, addChild, { id: 'period:1' }).doc;
    const added = event.nodes.at(-1);
    expect(added).toMatchObject({
      label: '',
      shape: 'round',
      style: { color: 'teal' },
    });
    const period = pure(doc, addSibling, { id: 'period:0' }).doc;
    expect(
      period.edges.find(e => e.to === (period.nodes[2] as { id: string }).id)
    ).toMatchObject({ from: 'section:0', dash: true, toHead: 'none' });
    const w = toMermaid(
      pure(doc, addChild, { id: 'period:1', node: { label: 'third' } }).doc,
      { type: 'timeline' }
    );
    expect(w.text).toContain('2021 : second : third');
  });
});
