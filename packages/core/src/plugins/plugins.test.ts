import { describe, expect, it } from 'vitest';

import { coerceDoc } from '../coerce';
import type { DiagramDoc } from '../model/types';
import { shapeBox } from '../shapes';
import { createDiagramStore } from '../store';
import { shapeSvg } from '../svg/shapes';
import {
  BUILTIN_COMMANDS,
  createCommandRegistry,
  createEditorRegistries,
  type EditorPlugin,
  installEditorPlugin,
  registerCommand,
  runCommand,
} from './commands';
import { createRegistries, installPlugin, runRules } from './index';
import { ACME } from './test-plugin';

const DOC: DiagramDoc = coerceDoc({
  nodes: [
    { id: 'api', shape: 'custom:acme/service', label: 'API', x: 0, y: 0 },
    { id: 'db', shape: 'cylinder', label: 'DB', x: 200, y: 0 },
  ],
  edges: [{ from: 'api', to: 'db', fromPort: 'health' }],
}).doc;

describe('a sample plugin in an editor', () => {
  it('adds a shape, a command and a rule that work together', () => {
    const r = createEditorRegistries();
    installEditorPlugin(ACME, r);

    // The shape: found by name, drawn through the shape output.
    const node = DOC.nodes[0];
    const definition = r.shapes.get(node.shape);
    expect(definition.name).toBe('custom:acme/service');
    const svg = shapeSvg(definition, node, shapeBox(r.shapes, node), {
      fill: 'var(--drawsmith-fill)',
      stroke: 'var(--drawsmith-teal)',
    });
    expect(svg).toContain('M8,0 H132 L140,35 L132,70 H8 L0,35 Z');

    // The rule: the document breaks it.
    const store = createDiagramStore({ doc: DOC });
    expect(runRules(store.getState().doc, r.rules)).toHaveLength(1);

    // The command, by name, through the store; then undone.
    expect(r.commands.get('custom:acme/assign-owner')?.title).toBe(
      'Assign owner'
    );
    store.select(['api']);
    const outcome = runCommand(store, r.commands, 'custom:acme/assign-owner', {
      owner: 'payments',
    });
    expect(outcome).toMatchObject({ ok: true, changed: true });
    expect(store.getState().doc.nodes[0].meta).toEqual({ owner: 'payments' });
    expect(runRules(store.getState().doc, r.rules)).toEqual([]);

    expect(store.undo()).toBe(true);
    expect(store.getState().doc).toEqual(DOC);
    expect(runRules(store.getState().doc, r.rules)).toHaveLength(1);
  });

  it('runs built-in commands by their names', () => {
    const r = createEditorRegistries();
    const store = createDiagramStore({ doc: DOC });
    runCommand(store, r.commands, 'relabel', { id: 'db', label: 'Orders' });
    expect(store.getState().doc.nodes[1].label).toBe('Orders');
    expect(r.commands.names()).toEqual(Object.keys(BUILTIN_COMMANDS));
    expect(() => runCommand(store, r.commands, 'custom:nope')).toThrow(
      'runCommand: no command is named custom:nope'
    );
  });

  it('keeps two editors apart', () => {
    const a = createEditorRegistries();
    const b = createEditorRegistries();
    installEditorPlugin(ACME, a);
    expect(b.commands.has('custom:acme/assign-owner')).toBe(false);
    expect(b.shapes.has('custom:acme/service')).toBe(false);
  });

  it('can sit on the registries a page already has', () => {
    const page = createRegistries();
    installPlugin(ACME, page);
    const editor = createEditorRegistries(page);
    expect(editor.commands.has('custom:acme/assign-owner')).toBe(false);
    installEditorPlugin(ACME, editor);
    expect(editor.commands.has('custom:acme/assign-owner')).toBe(true);
    expect(editor.shapes).toBe(page.shapes);
  });

  it('refuses the whole plugin when a command name is taken', () => {
    const r = createEditorRegistries();
    const plugin: EditorPlugin = {
      ...ACME,
      commands: [
        { name: 'addNode', run: () => ({ ops: [] }) },
        { name: 'custom:acme/assign-owner', run: () => ({ ops: [] }) },
        { name: 'custom:acme/x', run: 'no' as never },
      ],
    };
    registerCommand(
      'custom:acme/assign-owner',
      () => ({ ops: [] }),
      {},
      r.commands
    );
    const commands = r.commands.names();
    expect(() => installEditorPlugin(plugin, r)).toThrow(
      'installEditorPlugin("acme"): nothing was installed. commands[0]: the name "addNode" is not custom:<name> (1 to 64 letters, digits, ., _, :, / or -, starting with a letter or digit); commands[1]: custom:acme/assign-owner is already registered; commands[2]: run must be a function'
    );
    expect(r.commands.names()).toEqual(commands);
    expect(r.shapes.has('custom:acme/service')).toBe(false);
    expect(r.rules.names()).toEqual([]);
  });

  it('registers a host command with a title, once', () => {
    const r = createCommandRegistry();
    const run = () => ({ ops: [] });
    registerCommand('custom:noop', run, { title: 'Do nothing' }, r);
    registerCommand('custom:noop', run, { title: 'Do nothing' }, r);
    expect(r.get('custom:noop')).toEqual({
      name: 'custom:noop',
      run,
      title: 'Do nothing',
    });
    expect(() =>
      registerCommand('custom:noop', run, { title: 'Other' }, r)
    ).toThrow('registerCommand: custom:noop is already registered');
  });
});
