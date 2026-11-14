import { describe, expect, it } from 'vitest';

import { coerceDoc } from '../coerce';
import type { DiagramDoc } from '../model/types';
import { resolvePort, shapeBox } from '../shapes';
import { createDiagramStore } from '../store';
import { shapeSvg } from '../svg/shapes';
import {
  BUILTIN_COMMANDS,
  type CommandEntry,
  commandListProblems,
  commandRegistry,
  runCommand,
} from './commands';
import {
  type LayoutEngine,
  layoutListProblems,
  RULE_FAILED,
  type Rule,
  registriesOf,
  ruleListProblems,
  runRules,
} from './index';
import { ACME_COMMANDS, ACME_RULES, ACME_SHAPES } from './test-parts';

function doc(input: unknown): DiagramDoc {
  return coerceDoc(input).doc;
}

const DOC: DiagramDoc = doc({
  nodes: [
    { id: 'api', shape: 'custom:acme/service', label: 'API', x: 0, y: 0 },
    { id: 'db', shape: 'cylinder', label: 'DB', x: 200, y: 0 },
  ],
  edges: [{ from: 'api', to: 'db', fromPort: 'health' }],
});

const ROW: LayoutEngine = { name: 'custom:row', run: async d => ({ doc: d }) };

/** What `fn` throws, as its problems. */
function problemsOf(fn: () => unknown): readonly string[] | undefined {
  try {
    fn();
  } catch (error) {
    return (error as { problems?: readonly string[] }).problems;
  }
  return undefined;
}

describe("a host's definitions as lists", () => {
  it('give a shape, a command and a rule that work together', () => {
    const parts = registriesOf({ shapes: ACME_SHAPES, rules: ACME_RULES });

    const node = DOC.nodes[0];
    const definition = parts.shapes.get(node.shape);
    expect(definition.name).toBe('custom:acme/service');
    expect(
      shapeSvg(definition, node, shapeBox(parts.shapes, node), {
        fill: 'var(--drawsmith-fill)',
        stroke: 'var(--drawsmith-teal)',
      })
    ).toContain('M8,0 H132 L140,35 L132,70 H8 L0,35 Z');
    expect(resolvePort(parts.shapes, node, 'health')).toMatchObject({
      name: 'health',
      dir: 'right',
    });

    const store = createDiagramStore({ doc: DOC });
    expect(runRules(store.getState().doc, ACME_RULES)).toEqual([
      {
        rule: 'custom:acme/service-owner',
        path: 'nodes[0].meta.owner',
        code: 'acme/no-owner',
        message: 'Service api has no owner.',
      },
    ]);
    store.select(['api']);
    const outcome = runCommand(
      store,
      ACME_COMMANDS,
      'custom:acme/assign-owner',
      { owner: 'payments' }
    );
    expect(outcome).toMatchObject({ ok: true, changed: true });
    expect(runRules(store.getState().doc, ACME_RULES)).toEqual([]);
    expect(store.undo()).toBe(true);
    expect(store.getState().doc).toEqual(DOC);
  });

  it('keep the built-ins there for everyone, with no list', () => {
    const store = createDiagramStore({ doc: DOC });
    runCommand(store, undefined, 'relabel', { id: 'db', label: 'Orders' });
    expect(store.getState().doc.nodes[1].label).toBe('Orders');
    expect(commandRegistry().names()).toEqual(Object.keys(BUILTIN_COMMANDS));
    expect(commandRegistry(ACME_COMMANDS).names().at(-1)).toBe(
      'custom:acme/assign-owner'
    );
    expect(() => runCommand(store, [], 'custom:nope')).toThrow(
      'no command is named custom:nope'
    );
    expect(registriesOf({}).shapes.has('custom:acme/service')).toBe(false);
  });

  it('are made into registries once per list', () => {
    const lists = { shapes: ACME_SHAPES, layouts: [ROW], rules: ACME_RULES };
    const a = registriesOf(lists);
    const b = registriesOf({ ...lists });
    expect(b.shapes).toBe(a.shapes);
    expect(b.layouts).toBe(a.layouts);
    expect(b.rules).toBe(a.rules);
    expect(registriesOf({ layouts: [ROW] }).layouts).not.toBe(a.layouts);
    expect(registriesOf({}).shapes).toBe(registriesOf({ shapes: [] }).shapes);
  });

  it('refuse a whole call, naming every problem in every list', () => {
    const problems = problemsOf(() =>
      registriesOf({
        shapes: [...ACME_SHAPES, { ...ACME_SHAPES[0] }],
        layouts: [{ name: 'tree', run: ROW.run }],
        rules: [{ name: 'custom:x' } as unknown as Rule],
      })
    );
    expect(problems).toEqual([
      'shapes[1]: custom:acme/service appears twice',
      'layouts[0]: the name "tree" is not custom:<name> (1 to 64 letters, digits, ., _, :, / or -, starting with a letter or digit)',
      'rules[0]: check must be a function',
    ]);
    expect(() => registriesOf({ layouts: 'row' as never })).toThrow(
      'These definitions cannot be used, so none were: layouts must be an array.'
    );
  });

  it('refuse a built-in command name, a bad label and a name twice', () => {
    const run: CommandEntry['run'] = () => ({ ops: [] });
    expect(
      commandListProblems([
        { name: 'relabel', run },
        { name: 'custom:a', run, label: 3 as never },
        { name: 'custom:b', run },
        { name: 'custom:b', run },
      ])
    ).toEqual([
      'commands[0]: relabel is a built-in command; host commands are named custom:<name>',
      'commands[1]: label must be a string',
      'commands[3]: custom:b appears twice',
    ]);
    expect(layoutListProblems([ROW, ROW])).toEqual([
      'layouts[1]: custom:row appears twice',
    ]);
    expect(ruleListProblems(undefined)).toEqual([]);
  });
});

describe('rules', () => {
  it('report a throwing rule and still run the others', () => {
    const rules: Rule[] = [
      {
        name: 'custom:boom',
        check: () => {
          throw new Error('no network');
        },
      },
      { name: 'custom:junk', check: () => 'oops' as never },
      {
        name: 'custom:root',
        check: () => [{ path: '', code: 'acme/empty', message: 'Empty.' }],
      },
    ];
    const found = runRules(doc({ nodes: [], edges: [] }), rules);
    expect(found.map(f => [f.rule, f.code])).toEqual([
      ['custom:boom', RULE_FAILED],
      ['custom:junk', RULE_FAILED],
      ['custom:root', 'acme/empty'],
    ]);
    expect(found[0].message).toContain('no network');
  });

  it('leave the document as it was', () => {
    const before = JSON.stringify(DOC);
    runRules(DOC, ACME_RULES);
    expect(JSON.stringify(DOC)).toBe(before);
  });

  it('refuse a list with a name that is not custom:<name>', () => {
    expect(() => runRules(DOC, [{ name: 'owner', check: () => [] }])).toThrow(
      'rules[0]: the name "owner" is not custom:<name>'
    );
  });
});
