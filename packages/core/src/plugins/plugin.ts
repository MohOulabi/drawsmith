import {
  createShapeRegistry,
  defaultShapeRegistry,
  type ShapeRegistry,
  shapeDefinitionProblem,
} from '../shapes/registry';
import type { ShapeDefinition } from '../shapes/types';
import {
  createFormatRegistry,
  defaultFormatRegistry,
  type Format,
  type FormatRegistry,
  formatProblem,
} from './formats';
import {
  createLayoutRegistry,
  defaultLayoutRegistry,
  type LayoutEngine,
  type LayoutRegistry,
  layoutProblem,
} from './layouts';
import { entryProblem, type Lookup, type Named } from './registry';
import {
  createRuleRegistry,
  defaultRuleRegistry,
  type Rule,
  type RuleRegistry,
  ruleProblem,
} from './rules';

/**
 * A plugin: a plain object that bundles a team's extensions, so one package
 * can add shapes, rules, formats and layouts without touching the engine.
 * Every part is optional and every name is `custom:<name>`.
 *
 * This is everything a read-only page or a server can use. A plugin that
 * also adds commands is an `EditorPlugin` (from `@drawsmith/core/edit`), which
 * extends this type, so the same object serves both: `installPlugin` takes
 * its shapes, rules, formats and layouts and leaves its commands alone.
 */
export interface Plugin {
  /** Names the plugin in messages, such as `acme`. */
  readonly name: string;
  readonly shapes?: readonly ShapeDefinition[];
  readonly rules?: readonly Rule[];
  readonly formats?: readonly Format[];
  readonly layouts?: readonly LayoutEngine[];
  /** Commands, installed only by `installEditorPlugin`. Typed there. */
  readonly commands?: readonly unknown[];
}

/** One registry of each kind a read-only page or a server uses. */
export interface Registries {
  readonly shapes: ShapeRegistry;
  readonly rules: RuleRegistry;
  readonly formats: FormatRegistry;
  readonly layouts: LayoutRegistry;
}

/** A new set of registries: the built-in shapes and nothing else. */
export function createRegistries(): Registries {
  return {
    shapes: createShapeRegistry(),
    rules: createRuleRegistry(),
    formats: createFormatRegistry(),
    layouts: createLayoutRegistry(),
  };
}

/** The default registry of each kind, for apps that need only one set.
 *  Nothing reads them unless given them. */
export const defaultRegistries: Registries = {
  shapes: defaultShapeRegistry,
  rules: defaultRuleRegistry,
  formats: defaultFormatRegistry,
  layouts: defaultLayoutRegistry,
};

const KEYS: ReadonlySet<string> = new Set([
  'name',
  'shapes',
  'rules',
  'formats',
  'layouts',
  'commands',
]);

/** Adds to `out` what keeps the entries of one part of a plugin out of
 *  `registry`: an invalid entry, a name used twice in the part, or a name
 *  taken by another entry. */
export function partProblems<E extends Named>(
  out: string[],
  key: string,
  list: readonly E[] | undefined,
  registry: Lookup<E>,
  problem: (entry: E) => string | undefined,
  same?: (a: E | undefined, b: E) => boolean
): void {
  if (list === undefined) return;
  if (!Array.isArray(list)) {
    out.push(`${key} must be an array`);
    return;
  }
  const seen = new Set<unknown>();
  list.forEach((entry, i) => {
    const p =
      problem(entry) ??
      (seen.has(entry.name)
        ? `${entry.name} appears twice`
        : entryProblem(registry, entry, problem, same));
    if (p) out.push(`${key}[${i}]: ${p}`);
    seen.add(entry?.name);
  });
}

/** Everything that keeps `plugin`'s shapes, rules, formats and layouts out
 *  of `registries`. Empty when it can be installed. */
export function pluginProblems(
  plugin: Plugin,
  registries: Registries
): string[] {
  if (!plugin || typeof plugin !== 'object') return ['it is not an object'];
  const out: string[] = [];
  if (typeof plugin.name !== 'string' || !plugin.name)
    out.push('name must be a non-empty string');
  for (const key of Object.keys(plugin))
    if (!KEYS.has(key)) out.push(`${key} is not a part a plugin can have`);
  // A built-in name is refused by the definition check, so `has` only ever
  // finds host shapes here, and the shape registry compares by identity.
  partProblems(
    out,
    'shapes',
    plugin.shapes,
    registries.shapes,
    shapeDefinitionProblem,
    (a, b) => a === b
  );
  partProblems(out, 'rules', plugin.rules, registries.rules, ruleProblem);
  partProblems(
    out,
    'formats',
    plugin.formats,
    registries.formats,
    formatProblem
  );
  partProblems(
    out,
    'layouts',
    plugin.layouts,
    registries.layouts,
    layoutProblem
  );
  return out;
}

/** The error an install throws, listing every problem found. */
export function pluginError(
  fn: string,
  plugin: Plugin,
  problems: readonly string[]
): Error {
  return new Error(
    `${fn}(${JSON.stringify(plugin?.name)}): nothing was installed. ${problems.join('; ')}`
  );
}

/** Puts every part into its registry. Only after `pluginProblems` found
 *  nothing, so no `register` call can throw half way. */
export function applyPlugin(plugin: Plugin, registries: Registries): void {
  for (const s of plugin.shapes ?? []) registries.shapes.register(s);
  for (const r of plugin.rules ?? []) registries.rules.register(r);
  for (const f of plugin.formats ?? []) registries.formats.register(f);
  for (const l of plugin.layouts ?? []) registries.layouts.register(l);
}

/**
 * Installs a plugin's shapes, rules, formats and layouts into `registries`,
 * or the default ones: all of them, or, when any part is invalid or a name
 * is taken by something else, none of them, with an error that lists every
 * problem. Installing the same plugin again does nothing. Commands are left
 * alone; `installEditorPlugin` installs those.
 */
export function installPlugin(
  plugin: Plugin,
  registries: Registries = defaultRegistries
): void {
  const problems = pluginProblems(plugin, registries);
  if (problems.length) throw pluginError('installPlugin', plugin, problems);
  applyPlugin(plugin, registries);
}
