import { CUSTOM_NAME_RE } from '../schema/patterns';
import { definitionsError } from '../shapes/registry';

/** Anything a registry holds: an object with a name. */
export interface Named {
  readonly name: string;
}

/**
 * The definitions of one kind the engine looks up by name: layouts, rules or
 * commands. It is made whole from a list a host gives and never changes:
 * nothing reads a global one, so two editors on a page or two tenants on a
 * server each keep their own, and nothing can change them for everyone.
 */
export interface Registry<E extends Named> {
  /** The entry with this name, or undefined. */
  get(name: string): E | undefined;
  /** Whether an entry has this name. */
  has(name: string): boolean;
  /** Every name, in order (built-ins first). */
  names(): string[];
  /** Every entry, in order (built-ins first). */
  list(): E[];
}

/** Why `name` cannot name a host's part, or undefined when it can. */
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

/** Every problem that keeps `list` from being used as `key`, each naming
 *  its place: a list that is not an array, an entry that is not valid, or
 *  a name used twice. Empty when it can be used. */
export function listProblems<E extends Named>(
  key: string,
  list: unknown,
  problem: (entry: E) => string | undefined
): string[] {
  if (list === undefined) return [];
  if (!Array.isArray(list)) return [`${key} must be an array`];
  const out: string[] = [];
  const seen = new Set<unknown>();
  list.forEach((entry: E, i) => {
    const name = (entry as { name?: unknown } | undefined)?.name;
    const p =
      problem(entry) ?? (seen.has(name) ? `${name} appears twice` : undefined);
    if (p) out.push(`${key}[${i}]: ${p}`);
    seen.add(name);
  });
  return out;
}

/** A registry holding `builtins`, then `list`. */
function makeRegistry<E extends Named>(
  builtins: readonly E[],
  list: readonly E[]
): Registry<E> {
  const map = new Map<string, E>([...builtins, ...list].map(e => [e.name, e]));
  return {
    get: name => map.get(name),
    has: name => map.has(name),
    names: () => [...map.keys()],
    list: () => [...map.values()],
  };
}

/**
 * A function from a host's list to its registry: the built-ins, then the
 * list. The same list gives the same registry, so passing the same array
 * on every render costs nothing, and no list, or an empty one, gives the
 * built-ins' own. It throws an error naming every problem when the list
 * cannot be used, and makes nothing.
 */
export function registryFor<E extends Named>(
  key: string,
  problem: (entry: E) => string | undefined,
  builtins: readonly E[] = []
): (list?: readonly E[]) => Registry<E> {
  let builtInOnly: Registry<E> | undefined;
  const made = new WeakMap<object, Registry<E>>();
  return list => {
    if (list === undefined || (Array.isArray(list) && list.length === 0)) {
      builtInOnly ??= makeRegistry(builtins, []);
      return builtInOnly;
    }
    let registry = made.get(list);
    if (!registry) {
      const problems = listProblems(key, list, problem);
      if (problems.length) throw definitionsError(problems);
      registry = makeRegistry(builtins, list);
      made.set(list, registry);
    }
    return registry;
  };
}
