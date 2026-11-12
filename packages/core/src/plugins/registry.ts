import { CUSTOM_NAME_RE } from '../schema/patterns';

/** Anything a registry holds: an object with a name. */
export interface Named {
  readonly name: string;
}

/**
 * A set of named extensions of one kind: rules, formats, layouts or
 * commands. Like the shape registry, it is an explicit object: nothing reads
 * a global one, so two editors on a page or two tenants on a server each
 * keep their own.
 */
export interface Registry<E extends Named> {
  /** Adds an entry. Throws with a message naming the problem when the entry
   *  is not valid or its name is taken by another entry. Registering an
   *  equal entry again (the same fields) does nothing. */
  register(entry: E): void;
  /** The entry with this name, or undefined. */
  get(name: string): E | undefined;
  /** Whether an entry has this name. */
  has(name: string): boolean;
  /** Every name, in the order registered (built-ins first). */
  names(): string[];
  /** Every entry, in the order registered (built-ins first). */
  list(): E[];
}

/** Why `name` cannot name a host extension, or undefined when it can. */
export function nameProblem(name: unknown): string | undefined {
  return typeof name === 'string' && CUSTOM_NAME_RE.test(name)
    ? undefined
    : `the name ${JSON.stringify(name)} is not custom:<name> (1 to 64 letters, digits, ., _, :, / or -, starting with a letter or digit)`;
}

/** Why `entry` is not an object with a host name whose `keys` are
 *  functions, or undefined when it is. */
export function functionsProblem(
  entry: unknown,
  keys: readonly string[],
  optional: readonly string[] = []
): string | undefined {
  if (!entry || typeof entry !== 'object') return 'it is not an object';
  const e = entry as Record<string, unknown>;
  const name = nameProblem(e.name);
  if (name) return name;
  for (const k of keys)
    if (typeof e[k] !== 'function') return `${k} must be a function`;
  for (const k of optional)
    if (e[k] !== undefined && typeof e[k] !== 'function')
      return `${k} must be a function`;
  return undefined;
}

/** True when two entries have the same fields with the same values, so
 *  registering the second changes nothing. */
export function sameEntry(a: object | undefined, b: object): boolean {
  if (a === b) return true;
  if (!a) return false;
  const x = a as Record<string, unknown>;
  const y = b as Record<string, unknown>;
  const keys = Object.keys(x);
  return (
    keys.length === Object.keys(y).length && keys.every(k => x[k] === y[k])
  );
}

/** What a part check needs from a registry. The shape registry fits too. */
export interface Lookup<E> {
  has(name: string): boolean;
  get(name: string): E | undefined;
}

/** Why `entry` cannot join `registry`: it is not valid, or its name is taken
 *  by an entry that is not the same. Undefined when it can. */
export function entryProblem<E extends Named>(
  registry: Lookup<E>,
  entry: E,
  problem: (entry: E) => string | undefined,
  same: (a: E | undefined, b: E) => boolean = sameEntry
): string | undefined {
  return (
    problem(entry) ??
    (registry.has(entry.name) && !same(registry.get(entry.name), entry)
      ? `${entry.name} is already registered`
      : undefined)
  );
}

/** A new registry of one kind, holding `builtins`. Only host names
 *  (`custom:<name>`) can be registered; built-ins keep their plain names. */
export function createRegistry<E extends Named>(
  label: string,
  problem: (entry: E) => string | undefined,
  builtins: readonly E[] = []
): Registry<E> {
  const map = new Map<string, E>(builtins.map(e => [e.name, e]));
  const registry: Registry<E> = {
    register(entry) {
      const p = entryProblem(registry, entry, problem);
      if (p) throw new Error(`register${label}: ${p}`);
      if (!map.has(entry.name)) map.set(entry.name, entry);
    },
    get: name => map.get(name),
    has: name => map.has(name),
    names: () => [...map.keys()],
    list: () => [...map.values()],
  };
  return registry;
}
