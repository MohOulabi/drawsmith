/* What a kind shows of itself: its name in words, its words, the nodes it
   offers, its menu and panel rows, the sentences it adds to a
   description and the checks it brings. */

import { describe, expect, it } from 'vitest';

import { describeDoc } from '../describe';
import type { DiagramDoc } from '../model/types';
import { kindCommandEntries, kindCommandProblems } from '../parts/commands';
import { runRules } from '../parts/rules';
import { defineKind, type Kind, kindLabel } from './kind';
import { kindProblems } from './problems';
import { EDITED_TIMELINE, TIMELINE, timelineDoc } from './test-timeline';

describe('a kind’s name in words', () => {
  it('is its label, else made from its name', () => {
    expect(kindLabel(TIMELINE)).toBe('Timeline');
    expect(kindLabel({ name: 'custom:sales-funnel' })).toBe('Sales funnel');
    expect(kindLabel({ name: 'custom:orderFlow', label: '' })).toBe(
      'Order flow'
    );
  });
});

describe('extends, for the fields a kind shows', () => {
  it('merges words, nodes and rules name by name, and null removes one', () => {
    const mine = defineKind({
      extends: EDITED_TIMELINE,
      name: 'custom:roadmap',
      words: { addAfter: 'Add step after', event: null },
      nodes: { milestone: null, gate: { shape: 'hexagon' } },
      rules: { named: null },
    });
    expect(mine.words?.addAfter).toBe('Add step after');
    expect(mine.words?.milestone).toBe('Milestone');
    expect(mine.words && 'event' in mine.words).toBe(false);
    expect(Object.keys(mine.nodes ?? {})).toEqual(['event', 'gate']);
    expect(mine.rules).toBeUndefined();
    expect(kindProblems(mine)).toEqual([]);
    expect(kindCommandProblems(mine)).toEqual([]);
  });

  it('replaces the menu and the panel whole', () => {
    const mine = defineKind({
      extends: EDITED_TIMELINE,
      name: 'custom:roadmap',
      menu: [],
    });
    expect(mine.menu).toEqual([]);
    expect(mine.panel).toBe(EDITED_TIMELINE.panel);
  });
});

describe('the checkers', () => {
  it('say nothing of the test timeline', () => {
    expect(kindProblems(EDITED_TIMELINE)).toEqual([]);
    expect(kindCommandProblems(EDITED_TIMELINE)).toEqual([]);
  });

  it('name what a drawing reads that is wrong', () => {
    const bad = {
      name: 'custom:bad',
      label: 3,
      words: { a: 'A', b: 2 },
      describe: 'x',
      rules: { ok: { check: () => [] }, 'no!': { check: () => [] }, c: {} },
    } as unknown as Kind;
    expect(kindProblems(bad)).toEqual([
      'label must be a string',
      'words.b must be a string',
      "describe must be a function from a unit's document to sentences",
      "rules.no!: a rule's name is letters, digits, ., _ or -",
      'rules.c must be an object with check',
    ]);
  });

  it('name what an editor reads that is wrong', () => {
    const bad = {
      name: 'custom:bad',
      commands: { go: { run: () => ({ ops: [] }), label: 'Go' } },
      nodes: { a: { label: 'A' }, b: { shape: 'rect', w: 0 } },
      menu: [
        { command: 'go' },
        { command: 'nowhere' },
        { command: 'go', label: 1 },
        { action: 'selectFollowing' },
        { action: 'fly' },
        { action: 'selectContents', command: 'go' },
      ],
      panel: [
        { field: 'on', type: 'switch', read: () => true, command: 'go' },
        { field: '', type: 'colour', read: 1, command: 'nowhere' },
        { field: 'pick', type: 'choice', read: () => 'a', command: 'go' },
        {
          field: 'size',
          type: 'size',
          read: () => ({ w: 1, h: 1 }),
          command: 'go',
          args: {},
          isSet: true,
          min: 'none',
          needs: ['fly'],
          section: '',
        },
      ],
    } as unknown as Kind;
    expect(kindCommandProblems(bad)).toEqual([
      "commands.go.label: a kind's command is named in the kind's words, under go",
      'nodes.a must be an object with shape',
      'nodes.b.w must be a number above 0',
      "menu[1]: command must name one of the kind's own commands or a built-in one",
      "menu[2].label must be the key of one of the kind's words",
      'menu[4].action must be one of selectConnected, selectReachable, selectFollowing, selectContents',
      'menu[5]: a row with an action takes no command or args',
      'panel[1].field must name the field',
      'panel[1].type must be one of switch, number, text, choice, size',
      'panel[1].read must be a function from an element to its value',
      "panel[1]: command must name one of the kind's own commands or a built-in one",
      'panel[2].choices must be a list of strings for a choice',
      'panel[3].args must be a function of an element',
      'panel[3].isSet must be a function of an element',
      'panel[3].min must be a number',
      'panel[3].needs must be a list of move, resize, rotate, connect, editText and delete',
      "panel[3].section must be the key of one of the kind's words",
    ]);
  });
});

describe('a kind’s commands', () => {
  it('are named by the kind’s words', () => {
    const entries = kindCommandEntries([EDITED_TIMELINE]);
    const named = Object.fromEntries(entries.map(e => [e.name, e.label]));
    expect(named['custom:timeline/addAfter']).toBe('Add event after');
    expect(named['custom:timeline/setMilestone']).toBe('Make milestone');
  });
});

/** The timeline as a region beside a loose node. */
function regionDoc(): DiagramDoc {
  const doc = timelineDoc();
  return {
    version: 1,
    kind: 'free',
    nodes: [
      { id: 'note', label: 'Loose' },
      ...doc.nodes.map(n => ({ ...n, group: 'region:1' })),
    ],
    edges: doc.edges,
    groups: [{ id: 'region:1', layout: { name: 'custom:timeline' } }],
  };
}

describe('the description', () => {
  it('titles a document of a kind by its label and adds its sentences', () => {
    const told = describeDoc(timelineDoc(), { kinds: [TIMELINE] });
    expect(told.title).toBe('Timeline');
    expect(told.summary.startsWith('Timeline')).toBe(true);
    expect(told.lines.at(-1)).toBe('It runs from Founded to Today.');
  });

  it('tells a region of a kind as that kind', () => {
    const told = describeDoc(regionDoc(), { kinds: [TIMELINE] });
    expect(told.lines).toContain('It runs from Founded to Today.');
    expect(told.lines.some(l => l.startsWith('Timeline'))).toBe(true);
  });

  it('reads the words the kind is given', () => {
    const french = defineKind({
      extends: TIMELINE,
      name: TIMELINE.name,
      words: { runs: 'Elle va de', to: 'à' },
    });
    const told = describeDoc(timelineDoc(), { kinds: [french] });
    expect(told.lines.at(-1)).toBe('Elle va de Founded à Today.');
  });

  it('adds nothing for a describe that throws, and is as before with no kinds', () => {
    const broken = defineKind({
      name: TIMELINE.name,
      describe: () => {
        throw new Error('no');
      },
    });
    const plain = describeDoc(timelineDoc());
    const told = describeDoc(timelineDoc(), { kinds: [broken] });
    expect(told.lines).toEqual(plain.lines);
    expect(told.title).toBe('Timeline');
  });
});

describe('a kind’s rules', () => {
  const unnamed = (doc: DiagramDoc): DiagramDoc => ({
    ...doc,
    nodes: doc.nodes.map(n => (n.id === 'launch' ? { ...n, label: '' } : n)),
  });

  it('run over a document of the kind, named by the kind', () => {
    expect(runRules(unnamed(timelineDoc()), [], { kinds: [TIMELINE] })).toEqual(
      [
        {
          rule: 'custom:timeline/named',
          path: 'nodes[1].label',
          code: 'custom:unnamed-event',
          message: 'Every event needs a name.',
        },
      ]
    );
  });

  it('run over a region with paths in the whole document', () => {
    const found = runRules(unnamed(regionDoc()), [], { kinds: [TIMELINE] });
    expect(found.map(f => f.path)).toEqual(['nodes[2].label']);
  });

  it('report one that throws at the region', () => {
    const broken = defineKind({
      name: TIMELINE.name,
      rules: {
        bad: {
          check: () => {
            throw new Error('no');
          },
        },
      },
    });
    const found = runRules(regionDoc(), [], { kinds: [broken] });
    expect(found).toHaveLength(1);
    expect(found[0]?.path).toBe('groups[0]');
    expect(found[0]?.code).toBe('rule-failed');
  });

  it('do not run without kinds', () => {
    expect(runRules(unnamed(timelineDoc()), [])).toEqual([]);
  });
});
