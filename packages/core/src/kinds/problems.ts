import { BUILTIN_LAYOUTS } from '../model/constants';
import { nameProblem } from '../parts/registry';
import { shapeListProblems } from '../shapes/registry';
import type { Kind } from './kind';

/** A rule's short name: letters and digits, then also `.`, `_` and `-`. */
const SHORT_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;

/** The names of the library's own kinds, which a kind given in a list
 *  may have: it then takes the place of the library's own in an editor
 *  (`extends: mindMap`, `extends: sequence`). */
const OWN_NAMES: readonly unknown[] = ['mindmap', 'sequence'];

/** Whether `name` is the name of one of the library's own kinds
 *  (`mindmap`, `sequence`), which a kind given in a list may have in
 *  place of a `custom:` name.
 *  @internal */
export function isOwnKindName(name: unknown): boolean {
  return OWN_NAMES.includes(name);
}

/** The built-in layouts a kind may name: those a document may, and the
 *  sequence layout. */
const KIND_LAYOUTS: readonly string[] = [...BUILTIN_LAYOUTS, 'sequence'];

/** The facets of `Kind.editing`, each a switch. */
const FACETS = ['byPosition', 'bySize', 'bends', 'ends', 'reshape'] as const;

/**
 * Everything that keeps `kind` from being drawn, each as a sentence
 * naming the field it is about (`layout.run must be a function`). Empty
 * when the kind can be drawn. It never throws, whatever it is given.
 *
 * It reads what a drawing reads, so a viewer loads no command to ask it.
 * What only an editor reads, a kind's `commands`, `keys`, `nodes`,
 * `menu` and `panel`, is checked by `kindCommandProblems` in
 * `@drawsmith/core/edit`, and whatever edits asks both.
 */
export function kindProblems(kind: Kind): string[] {
  const given: unknown = kind;
  if (!given || typeof given !== 'object') return ['it is not an object'];
  const k = given as Record<string, unknown>;
  const out: string[] = [];
  const name = OWN_NAMES.includes(k.name) ? undefined : nameProblem(k.name);
  if (name) out.push(name);
  if (k.extends !== undefined)
    out.push('extends is read by defineKind: make the kind with it');
  const layout = k.layout;
  if (typeof layout === 'string') {
    if (!KIND_LAYOUTS.includes(layout))
      out.push(
        `layout ${JSON.stringify(layout)} is not a built-in layout (${KIND_LAYOUTS.join(', ')}); give a layout of the kind's own as an object with run`
      );
  } else if (layout !== undefined) {
    const own = layout as Record<string, unknown> | null;
    if (!own || typeof own !== 'object')
      out.push('layout must be a built-in layout name or an object with run');
    else {
      if (typeof own.run !== 'function')
        out.push('layout.run must be a function');
      if (own.editing !== undefined)
        out.push(
          "layout.editing is not read in a kind: say it in the kind's own editing"
        );
    }
  }
  const editing = k.editing;
  if (editing !== undefined) {
    if (!editing || typeof editing !== 'object')
      out.push('editing must be an object');
    else {
      for (const facet of FACETS) {
        const value = (editing as Record<string, unknown>)[facet];
        if (value !== undefined && typeof value !== 'boolean')
          out.push(`editing.${facet} must be true or false`);
      }
      for (const asked of ['order', 'walk'] as const) {
        const value = (editing as Record<string, unknown>)[asked];
        if (value !== undefined && typeof value !== 'function')
          out.push(`editing.${asked} must be a function`);
      }
      const idFields = (editing as Record<string, unknown>).idFields;
      if (
        idFields !== undefined &&
        (!Array.isArray(idFields) ||
          !idFields.every(
            f => typeof f === 'string' && /^[^.]+(\.[^.]+)*$/.test(f)
          ))
      )
        out.push(
          "editing.idFields must be a list of dot paths to the fields that hold ids, as 'meta.stage'"
        );
      const needs = (editing as Record<string, unknown>).needs;
      if (needs !== undefined && typeof needs !== 'function')
        out.push(
          'editing.needs must be a function from a unit and an element to the ids it needs'
        );
    }
  }
  if (k.lines !== undefined && k.lines !== 'branches')
    out.push("lines must be 'branches'");
  const grouped = k.grouped;
  if (grouped !== undefined && grouped !== 'always' && grouped !== 'never')
    out.push("grouped must be 'always' or 'never'");
  else if (grouped !== undefined) {
    const seats = setsEveryPlace(layout, editing);
    if (grouped === 'never' && seats)
      out.push(
        "grouped 'never' cannot be given with a layout that sets every place (layout 'radial', or editing.byPosition false): its things could not stand loose on the canvas"
      );
    if (grouped === 'always' && !seats)
      out.push(
        "grouped 'always' needs a layout that sets every place (layout 'radial', or editing.byPosition false): a region places what it holds"
      );
  }
  if (k.label !== undefined && typeof k.label !== 'string')
    out.push('label must be a string');
  const words = k.words;
  if (words !== undefined) {
    if (!words || typeof words !== 'object')
      out.push('words must be an object of strings by key');
    else
      for (const [key, word] of Object.entries(words))
        if (typeof word !== 'string') out.push(`words.${key} must be a string`);
  }
  if (k.describe !== undefined && typeof k.describe !== 'function')
    out.push("describe must be a function from a unit's document to sentences");
  const rules = k.rules;
  if (rules !== undefined) {
    if (!rules || typeof rules !== 'object')
      out.push('rules must be an object of rules by name');
    else
      for (const [name, rule] of Object.entries(rules)) {
        if (typeof (rule as { check?: unknown } | null)?.check !== 'function')
          out.push(`rules.${name} must be an object with check`);
        else if (!SHORT_NAME.test(name))
          out.push(
            `rules.${name}: a rule's name is letters, digits, ., _ or -`
          );
      }
  }
  if (k.shapes !== undefined) out.push(...shapeListProblems(k.shapes));
  if (k.look !== undefined && typeof k.look !== 'function')
    out.push('look must be a function from a node to how it looks');
  if (k.handles !== undefined && typeof k.handles !== 'function')
    out.push('handles must be a function from a thing to its handles');
  if (k.read !== undefined && typeof k.read !== 'function')
    out.push(
      'read must be a function from text to a document of the kind, or null'
    );
  if (k.write !== undefined && typeof k.write !== 'function')
    out.push('write must be a function from a document of the kind to text');
  return out;
}

/** Whether a kind with this `layout` and `editing` sets every place of
 *  its things itself, as the editor reads it: `editing.byPosition` when
 *  given, else true only under a mind map's or a sequence diagram's
 *  layout. */
function setsEveryPlace(layout: unknown, editing: unknown): boolean {
  const byPosition =
    editing && typeof editing === 'object'
      ? (editing as Record<string, unknown>).byPosition
      : undefined;
  if (typeof byPosition === 'boolean') return !byPosition;
  return layout === 'radial' || layout === 'sequence';
}

/** The problems of each list checked, so the same array is read once. */
const CHECKED = new WeakMap<object, string[]>();

/** Every problem that keeps a list of kinds from being used, each naming
 *  its place (`kinds[1]: layout.run must be a function`): a list that is
 *  not an array, a kind with a problem, or a name used twice. Empty when
 *  it can be used.
 *  @internal */
export function kindListProblems(list: unknown): string[] {
  if (list === undefined) return [];
  if (!Array.isArray(list)) return ['kinds must be an array'];
  const known = CHECKED.get(list);
  if (known) return known;
  const out: string[] = [];
  const seen = new Set<unknown>();
  list.forEach((kind: Kind, i) => {
    for (const p of kindProblems(kind)) out.push(`kinds[${i}]: ${p}`);
    const name = (kind as { name?: unknown } | undefined)?.name;
    if (seen.has(name)) out.push(`kinds[${i}]: ${name} appears twice`);
    seen.add(name);
  });
  CHECKED.set(list, out);
  return out;
}
