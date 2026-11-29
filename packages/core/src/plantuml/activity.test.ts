import { describe, expect, it } from 'vitest';

import type { DiagramDoc } from '../model/types';
import { codes, readDoc, uml } from './test-helpers';

/** The lines of a document as `from > to (label)`, by node labels. */
function flow(doc: DiagramDoc): string[] {
  const name = (id: string): string => {
    const n = doc.nodes.find(x => x.id === id);
    return n?.label || n?.shape || id;
  };
  return doc.edges.map(
    e => `${name(e.from)} > ${name(e.to)}${e.label ? ` (${e.label})` : ''}`
  );
}

describe('PlantUML activity diagrams', () => {
  it('reads start, actions and stop as a flowchart', () => {
    const { doc } = readDoc(
      uml('start\n:Open the form;\n:Fill it in\nover two lines;\nstop')
    );
    expect(doc.kind).toBe('flowchart');
    expect(doc.nodes.map(n => [n.shape, n.label ?? null])).toEqual([
      ['initial', null],
      ['round', 'Open the form'],
      ['round', 'Fill it in\nover two lines'],
      ['final', null],
    ]);
    expect(flow(doc)).toEqual([
      'initial > Open the form',
      'Open the form > Fill it in\nover two lines',
      'Fill it in\nover two lines > final',
    ]);
  });

  it('joins every branch of an if to the step after it', () => {
    const { doc } = readDoc(
      uml(
        [
          'if (In stock?) then (yes)',
          '  :Ship;',
          'elseif (On order?) then (yes)',
          '  :Wait;',
          'else (no)',
          '  :Refund;',
          'endif',
          ':Notify;',
          'if (Gift?) then (yes)',
          '  :Wrap;',
          'endif',
          ':Done;',
        ].join('\n')
      )
    );
    expect(flow(doc)).toEqual([
      'In stock? > Ship (yes)',
      'In stock? > On order?',
      'On order? > Wait (yes)',
      'On order? > Refund (no)',
      'Ship > Notify',
      'Wait > Notify',
      'Refund > Notify',
      'Notify > Gift?',
      'Gift? > Wrap (yes)',
      'Wrap > Done',
      'Gift? > Done',
    ]);
  });

  it('draws while and repeat back to their start', () => {
    const { doc } = readDoc(
      uml(
        [
          'while (More pages?) is (yes)',
          '  :Read a page;',
          'endwhile (no)',
          'repeat',
          '  :Ask for the code;',
          'repeat while (Wrong code?) is (yes) not (no)',
          ':Enter;',
        ].join('\n')
      )
    );
    expect(flow(doc)).toEqual([
      'More pages? > Read a page (yes)',
      'Read a page > More pages?',
      'More pages? > Ask for the code (no)',
      'Ask for the code > Wrong code?',
      'Wrong code? > Ask for the code (yes)',
      'Wrong code? > Enter (no)',
    ]);
  });

  it('opens a fork on one bar and closes it on another', () => {
    const { doc } = readDoc(
      uml(
        'fork\n:A;\nfork again\n:B;\nend fork\n:C;\nsplit\n:D;\nsplit again\n:E;\nend split\n:F;'
      )
    );
    expect(doc.nodes.filter(n => n.shape === 'bar')).toHaveLength(2);
    expect(flow(doc)).toEqual([
      'bar > A',
      'bar > B',
      'A > bar',
      'B > bar',
      'bar > C',
      'C > D',
      'C > E',
      'D > F',
      'E > F',
    ]);
  });

  it('reads switch cases, labelled arrows and arrow colours', () => {
    const { doc } = readDoc(
      uml(
        [
          'switch (Plan?)',
          'case (free)',
          '  :Show ads;',
          'case (paid)',
          '  :Hide ads;',
          'endswitch',
          '-[#red,dashed]-> then;',
          ':Load the page;',
        ].join('\n')
      )
    );
    expect(flow(doc)).toEqual([
      'Plan? > Show ads (free)',
      'Plan? > Hide ads (paid)',
      'Show ads > Load the page (then)',
      'Hide ads > Load the page (then)',
    ]);
    expect(doc.edges[2]).toMatchObject({
      dash: true,
      style: { color: '#ff0000' },
    });
  });

  it('reads swimlanes and partitions as frames', () => {
    const { doc, r } = readDoc(
      uml(
        '|Sales|\n:Quote;\n|#LightBlue|Finance|\npartition Approval {\n:Approve;\n}\n|Sales|\n:Send;'
      )
    );
    expect(doc.groups).toEqual([
      { id: 'lane:0', label: 'Sales' },
      { id: 'lane:1', label: 'Finance', style: { fill: '#add8e6' } },
      { id: 'group:0', label: 'Approval', group: 'lane:1' },
    ]);
    expect(doc.nodes.map(n => [n.label, n.group])).toEqual([
      ['Quote', 'lane:0'],
      ['Approve', 'group:0'],
      ['Send', 'lane:0'],
    ]);
    expect(codes(r)).toContain('approximate-position');
  });

  it('ties notes to the step before them, and reads colours', () => {
    const { doc } = readDoc(
      uml(
        'skinparam activityBackgroundColor #FFFDE7\n:Check;\nnote right: twice a day\n#Pink:Alert;\nfloating note left: on its own'
      )
    );
    expect(doc.nodes.map(n => [n.id, n.shape, n.style ?? null])).toEqual([
      ['node:0', 'round', { fill: '#fffde7' }],
      ['note:0', 'note', null],
      ['node:1', 'round', { fill: '#ffc0cb' }],
      ['note:1', 'note', null],
    ]);
    expect(doc.edges.map(e => [e.from, e.to])).toEqual([
      ['note:0', 'node:0'],
      ['node:0', 'node:1'],
    ]);
  });

  it('warns about block ends that close nothing', () => {
    const { r } = readDoc(uml(':A;\nendif\nend fork\nendwhile'));
    expect(
      r.warnings.filter(w => w.code === 'unexpected-end').map(w => w.line)
    ).toEqual([3, 4, 5]);
  });
});
