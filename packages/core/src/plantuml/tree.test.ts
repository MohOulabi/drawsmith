import { describe, expect, it } from 'vitest';

import { fromPlantUML } from './from-plantuml';
import { codes, expectValidDoc } from './test-helpers';

const read = (text: string) => {
  const r = fromPlantUML(text);
  return { r, doc: expectValidDoc(r) };
};

describe('PlantUML mind maps', () => {
  it('reads levels of marks into a tree drawn to one side', () => {
    const { doc, r } = read(
      '@startmindmap\n* Trip\n** Flights\n*** Outbound\n** Hotel\n**_ Visa\n@endmindmap'
    );
    expect(r).toMatchObject({ type: 'mindmap' });
    expect(doc.kind).toBe('mindmap');
    expect(doc.oneSided).toBe(true);
    expect(doc.nodes.map(n => [n.id, n.label, n.shape ?? null])).toEqual([
      ['node:0', 'Trip', 'round'],
      ['node:1', 'Flights', 'round'],
      ['node:2', 'Outbound', 'round'],
      ['node:3', 'Hotel', 'round'],
      ['node:4', 'Visa', null],
    ]);
    expect(doc.edges.map(e => [e.id, e.from, e.to])).toEqual([
      ['link:0', 'node:0', 'node:1'],
      ['link:1', 'node:1', 'node:2'],
      ['link:2', 'node:0', 'node:3'],
      ['link:3', 'node:0', 'node:4'],
    ]);
  });

  it('shares the sides when a branch is written to the left', () => {
    const { doc, r } = read(
      '@startmindmap\n+ Plan\n++ Do\n-- Check\n@endmindmap'
    );
    expect(doc.oneSided).toBeUndefined();
    expect(codes(r)).toContain('approximate-position');
  });

  it('reads words over several lines, colours, and Markdown indentation', () => {
    const { doc } = read(
      '@startmindmap\n* Root\n  * [#Gold] not a colour here\n  * :two\n  lines;\n    * deep\n@endmindmap'
    );
    expect(doc.nodes.map(n => n.label)).toEqual([
      'Root',
      '[#Gold] not a colour here',
      'two\nlines',
      'deep',
    ]);
    expect(doc.edges.map(e => [e.from, e.to])).toEqual([
      ['node:0', 'node:1'],
      ['node:0', 'node:2'],
      ['node:2', 'node:3'],
    ]);
    const { doc: coloured } = read('@startmindmap\n*[#Gold] Root\n@endmindmap');
    expect(coloured.nodes[0]?.style).toEqual({ fill: '#ffd700' });
  });

  it('warns about a second root and a line it cannot read', () => {
    const { r } = read('@startmindmap\n* One\n* Two\njust words\n@endmindmap');
    expect(
      r.warnings
        .filter(w => w.severity === 'warning')
        .map(w => [w.code, w.line])
    ).toEqual([
      ['second-root', 3],
      ['invalid-line', 4],
    ]);
  });
});

describe('PlantUML work breakdowns', () => {
  it('reads items into a document laid out as a tree', () => {
    const { doc, r } = read(
      '@startwbs\n* Release\n** Build\n*** Compile\n** Test\n***_ Manual pass\n@endwbs'
    );
    expect(r).toMatchObject({ type: 'wbs' });
    expect([doc.kind, doc.layout]).toEqual(['free', 'tree']);
    expect(doc.nodes.map(n => [n.label, n.shape])).toEqual([
      ['Release', 'rect'],
      ['Build', 'rect'],
      ['Compile', 'rect'],
      ['Test', 'rect'],
      ['Manual pass', 'text'],
    ]);
    expect(doc.edges.map(e => [e.from, e.to, e.toHead])).toEqual([
      ['node:0', 'node:1', 'none'],
      ['node:1', 'node:2', 'none'],
      ['node:0', 'node:3', 'none'],
      ['node:3', 'node:4', 'none'],
    ]);
  });
});
