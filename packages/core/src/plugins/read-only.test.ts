/* Plugins on a read-only page: nothing in this file imports editing code at
   run time (the sample plugin's only edit-side imports are types). */

import { describe, expect, it } from 'vitest';

import { coerceDoc } from '../coerce';
import type { DiagramDoc } from '../model/types';
import { resolvePort } from '../shapes';
import {
  createRegistries,
  createRuleRegistry,
  detectFormat,
  type Format,
  installPlugin,
  type LayoutEngine,
  type Plugin,
  RULE_FAILED,
  registerFormat,
  registerLayout,
  registerRule,
  runRules,
} from './index';
import { ACME } from './test-plugin';

function doc(input: unknown): DiagramDoc {
  return coerceDoc(input).doc;
}

const SERVICE_DOC = doc({
  nodes: [{ id: 'api', shape: 'custom:acme/service', label: 'API' }],
  edges: [],
});

const OWNED_DOC = doc({
  nodes: [
    {
      id: 'api',
      shape: 'custom:acme/service',
      label: 'API',
      meta: { owner: 'payments' },
    },
  ],
  edges: [],
});

describe('installPlugin', () => {
  it('gives a read-only page the shapes and rules of an editor plugin', () => {
    const r = createRegistries();
    installPlugin(ACME, r);
    expect(r.shapes.has('custom:acme/service')).toBe(true);
    expect(resolvePort(r.shapes, SERVICE_DOC.nodes[0], 'health')).toMatchObject(
      { name: 'health', dir: 'right', x: 140, y: 35 }
    );
    expect(runRules(SERVICE_DOC, r.rules)).toEqual([
      {
        rule: 'custom:acme/service-owner',
        path: 'nodes[0].meta.owner',
        code: 'acme/no-owner',
        message: 'Service api has no owner.',
      },
    ]);
    expect(runRules(OWNED_DOC, r.rules)).toEqual([]);
  });

  it('keeps two sets of registries apart', () => {
    const a = createRegistries();
    const b = createRegistries();
    installPlugin(ACME, a);
    expect(b.shapes.has('custom:acme/service')).toBe(false);
    expect(b.rules.names()).toEqual([]);
    expect(runRules(SERVICE_DOC, b.rules)).toEqual([]);
  });

  it('does nothing when the same plugin is installed again', () => {
    const r = createRegistries();
    installPlugin(ACME, r);
    installPlugin(ACME, r);
    expect(r.rules.names()).toEqual(['custom:acme/service-owner']);
  });

  it('refuses the whole plugin when a name is taken, listing why', () => {
    const r = createRegistries();
    registerRule('custom:acme/service-owner', () => [], r.rules);
    const before = r.shapes.names();
    expect(() => installPlugin(ACME, r)).toThrow(
      'installPlugin("acme"): nothing was installed. rules[0]: custom:acme/service-owner is already registered'
    );
    expect(r.shapes.names()).toEqual(before);
    expect(r.rules.names()).toEqual(['custom:acme/service-owner']);
  });

  it('refuses the whole plugin when any part is invalid', () => {
    const r = createRegistries();
    const bad = {
      name: 'broken',
      shapes: [ACME.shapes?.[0], { ...ACME.shapes?.[0], name: 'rect' }],
      rules: [{ name: 'custom:ok', check: () => [] }, { name: 'custom:x' }],
      formats: [{ name: 'yaml', detect: () => true, parse: () => ({}) }],
      layouts: [
        { name: 'custom:l', run: async (d: DiagramDoc) => ({ doc: d }) },
        { name: 'custom:l', run: async (d: DiagramDoc) => ({ doc: d }) },
      ],
      extras: [],
    } as unknown as Plugin;
    let message = '';
    try {
      installPlugin(bad, r);
    } catch (e) {
      message = (e as Error).message;
    }
    expect(message).toContain('extras is not a part a plugin can have');
    expect(message).toContain(
      'shapes[1]: the name "rect" is not custom:<name>'
    );
    expect(message).toContain('rules[1]: check must be a function');
    expect(message).toContain(
      'formats[0]: the name "yaml" is not custom:<name>'
    );
    expect(message).toContain('layouts[1]: custom:l appears twice');
    expect(r.shapes.has('custom:acme/service')).toBe(false);
    expect(r.rules.names()).toEqual([]);
    expect(r.layouts.names()).toEqual([]);
  });

  it('refuses a shape name taken by another definition', () => {
    const r = createRegistries();
    const shape = ACME.shapes?.[0];
    if (!shape) throw new Error('no shape');
    r.shapes.register({ ...shape });
    expect(() => installPlugin(ACME, r)).toThrow(
      'shapes[0]: custom:acme/service is already registered'
    );
    expect(r.rules.names()).toEqual([]);
  });

  it('refuses something that is not a plugin', () => {
    expect(() =>
      installPlugin(null as unknown as Plugin, createRegistries())
    ).toThrow('it is not an object');
  });
});

describe('rules', () => {
  it('reports a throwing rule and still runs the others', () => {
    const rules = createRuleRegistry();
    registerRule(
      'custom:boom',
      () => {
        throw new Error('no network');
      },
      rules
    );
    registerRule('custom:junk', () => 'oops' as never, rules);
    registerRule(
      'custom:root',
      () => [{ path: '', code: 'acme/empty', message: 'Empty.' }],
      rules
    );
    const found = runRules(doc({ nodes: [], edges: [] }), rules);
    expect(found.map(f => [f.rule, f.code])).toEqual([
      ['custom:boom', RULE_FAILED],
      ['custom:junk', RULE_FAILED],
      ['custom:root', 'acme/empty'],
    ]);
    expect(found[0].message).toContain('no network');
  });

  it('leaves the document as it was', () => {
    const r = createRegistries();
    installPlugin(ACME, r);
    const before = JSON.stringify(SERVICE_DOC);
    runRules(SERVICE_DOC, r.rules);
    expect(JSON.stringify(SERVICE_DOC)).toBe(before);
  });

  it('refuses a name that is not custom:<name>', () => {
    expect(() => registerRule('owner', () => [], createRuleRegistry())).toThrow(
      'registerRule: the name "owner" is not custom:<name>'
    );
  });
});

describe('formats', () => {
  const lines: Format = {
    name: 'custom:lines',
    detect: text => text.startsWith('lines\n'),
    parse: text => ({
      doc: {
        nodes: text
          .split('\n')
          .slice(1)
          .filter(Boolean)
          .map(label => ({ label })),
      },
      warnings: [],
    }),
    serialize: d => ['lines', ...d.nodes.map(n => n.label ?? '')].join('\n'),
  };
  const yaml: Format = {
    name: 'custom:acme/yaml',
    detect: text => text.startsWith('drawsmith:'),
    parse: () => ({
      doc: { nodes: [] },
      warnings: [{ path: '', code: 'acme/empty', message: 'Nothing read.' }],
    }),
  };
  const throwing: Format = {
    name: 'custom:throws',
    detect: () => {
      throw new Error('bad');
    },
    parse: () => ({ doc: {}, warnings: [] }),
  };

  it('picks the format whose detect accepts the input, or none', () => {
    const r = createRegistries();
    registerFormat(throwing, r.formats);
    registerFormat(lines, r.formats);
    registerFormat(yaml, r.formats);
    expect(detectFormat('drawsmith:\n', r.formats)).toBe(yaml);
    const found = detectFormat('lines\nA\nB\n', r.formats);
    expect(found).toBe(lines);
    const parsed = found?.parse('lines\nA\nB\n');
    const { doc: read } = coerceDoc(parsed?.doc);
    expect(read.nodes.map(n => n.label)).toEqual(['A', 'B']);
    expect(lines.serialize?.(read)).toBe('lines\nA\nB');
    expect(detectFormat('graph TD; a-->b', r.formats)).toBeUndefined();
  });

  it('refuses a format without parse', () => {
    const r = createRegistries();
    expect(() =>
      registerFormat(
        { name: 'custom:x', detect: () => true } as never,
        r.formats
      )
    ).toThrow('registerFormat: parse must be a function');
  });
});

describe('layouts', () => {
  it('finds an engine by the custom name a document asks for', async () => {
    const r = createRegistries();
    const rings: LayoutEngine['run'] = async (d, options) => ({
      doc: {
        ...d,
        nodes: d.nodes.map((n, i) => ({
          ...n,
          x: i * options.shapes.get(n.shape).size.w,
          y: 0,
        })),
      },
    });
    registerLayout('custom:acme/rings', rings, r.layouts);
    const input = doc({
      layout: 'custom:acme/rings',
      nodes: [{ id: 'a' }, { id: 'b' }],
      edges: [],
    });
    const engine = input.layout ? r.layouts.get(input.layout) : undefined;
    expect(engine?.name).toBe('custom:acme/rings');
    const result = await engine?.run(input, {
      shapes: r.shapes,
      sizes: { nodes: [], groupTitles: [], edgeLabels: [] },
    });
    expect(result?.doc.nodes.map(n => n.x)).toEqual([0, 138]);
    expect(input.nodes[0].x).toBeUndefined();
    expect(createRegistries().layouts.get('custom:acme/rings')).toBeUndefined();
  });

  it('refuses a built-in layout name', () => {
    const r = createRegistries();
    expect(() =>
      registerLayout('layered', async d => ({ doc: d }), r.layouts)
    ).toThrow('registerLayout: the name "layered" is not custom:<name>');
  });
});
