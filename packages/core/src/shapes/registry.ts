import { BUILTIN_SHAPES, type DiagramNode, LIMITS } from '../model';
import { CUSTOM_NAME_RE } from '../schema/patterns';
import { BUILTIN_DEFINITIONS } from './builtins';
import { isClosedPath, portProblem } from './check';
import type { ShapeDefinition, ShapeSize } from './types';

/**
 * The shapes the engine's steps look nodes up in: the built-ins and the
 * host's own. It is made whole from the list a host gives (`shapes` on
 * `renderDiagram`, the viewer, the editor and the rest) and never changes,
 * so two editors on a page, a server rendering for two tenants, or two
 * copies of the package in one bundle each draw with their own shapes and
 * nothing can change them for everyone at once.
 */
export interface ShapeRegistry {
  /** The definition for a shape name. Never throws: an absent name, or a
   *  name not in the list, gives `rect`. */
  get(name: string | undefined): ShapeDefinition;
  /** Whether the name is a built-in or one of the host's shapes. */
  has(name: string): boolean;
  /** Every name, built-ins first, then the host's in the order given. */
  names(): string[];
}

const BUILTINS: ReadonlyMap<string, ShapeDefinition> = new Map(
  BUILTIN_DEFINITIONS.map(d => [d.name, d])
);
const RECT = BUILTINS.get('rect') as ShapeDefinition;

/** The smallest a resize may make any shape that does not say otherwise. */
export const DEFAULT_MIN_SIZE: ShapeSize = { w: 54, h: 40 };

/** The smallest size a resize may make a node of this shape. */
export function minSizeOf(definition: ShapeDefinition): ShapeSize {
  const min = definition.minSize ?? DEFAULT_MIN_SIZE;
  return {
    w: Math.min(min.w, definition.size.w),
    h: Math.min(min.h, definition.size.h),
  };
}

function sizeProblem(size: unknown, what: string): string | undefined {
  const s = size as ShapeSize | undefined;
  for (const k of ['w', 'h'] as const) {
    const v = s?.[k];
    if (typeof v !== 'number' || !(v > 0 && v <= LIMITS.size))
      return `${what}.${k} must be a number above 0 and at most ${LIMITS.size}`;
  }
  return undefined;
}

/** How many single letters must change to turn `a` into `b`. */
function distance(a: string, b: string): number {
  let row = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++)
      next[j] = Math.min(
        (row[j] ?? 0) + 1,
        (next[j - 1] ?? 0) + 1,
        (row[j - 1] ?? 0) + (a[i - 1] === b[j - 1] ? 0 : 1)
      );
    row = next;
  }
  return row[b.length] ?? 0;
}

/** What to write in place of a stand-in that is not a built-in shape: the
 *  built-in it most likely means (the same name in other letter cases, a
 *  name it starts or ends with, or one a letter or two away), else every
 *  name allowed. */
function standInHint(given: unknown): string {
  const g = typeof given === 'string' ? given.toLowerCase() : '';
  let best: string | undefined;
  let least = Infinity;
  for (const name of BUILTIN_SHAPES) {
    const n = name.toLowerCase();
    const d =
      n === g
        ? 0
        : n.length >= 3 && (g.startsWith(n) || g.endsWith(n) || n.startsWith(g))
          ? 1
          : distance(g, n);
    if (d < least) [best, least] = [name, d];
  }
  return best && g.length >= 3 && least <= Math.max(2, g.length / 3)
    ? `the nearest is ${JSON.stringify(best)}`
    : `use one of ${BUILTIN_SHAPES.join(', ')}`;
}

/**
 * Why a definition cannot be one of a host's shapes, or undefined when it can. It calls
 * the definition's functions once at its default size, with a node that has
 * only an id and the shape, to catch outlines that are not closed and ports
 * that break the naming rules.
 */
export function shapeProblem(definition: ShapeDefinition): string | undefined {
  const d = definition as Partial<ShapeDefinition> | undefined;
  if (!d || typeof d !== 'object') return 'the definition is not an object';
  if (typeof d.name !== 'string' || !CUSTOM_NAME_RE.test(d.name))
    return `the name ${JSON.stringify(d.name)} is not custom:<name> (1 to 64 letters, digits, ., _, :, / or -, starting with a letter or digit)`;
  const size = sizeProblem(d.size, 'size');
  if (size) return size;
  if (d.minSize !== undefined) {
    const min = sizeProblem(d.minSize, 'minSize');
    if (min) return min;
    if (
      d.minSize.w > (d.size as ShapeSize).w ||
      d.minSize.h > (d.size as ShapeSize).h
    )
      return 'minSize must not be larger than size';
  }
  if (typeof d.outline !== 'function') return 'outline must be a function';
  for (const k of ['parts', 'label'] as const)
    if (d[k] !== undefined && typeof d[k] !== 'function')
      return `${k} must be a function`;
  if (d.radius !== undefined && typeof d.radius !== 'boolean')
    return 'radius must be true or false';
  if (d.icon !== undefined && typeof d.icon !== 'boolean')
    return 'icon must be true or false';
  if (d.category !== undefined && typeof d.category !== 'string')
    return 'category must be a string';
  if (
    d.standIn !== undefined &&
    !(BUILTIN_SHAPES as readonly unknown[]).includes(d.standIn)
  )
    return `standIn ${JSON.stringify(d.standIn)} is not a built-in shape; ${standInHint(d.standIn)}`;
  const { w, h } = d.size as ShapeSize;
  const node: DiagramNode = {
    id: 'probe',
    shape: d.name as `custom:${string}`,
  };
  let outline: unknown;
  try {
    outline = d.outline(w, h, node);
  } catch (e) {
    return `outline threw at the default size: ${String(e)}`;
  }
  if (!isClosedPath(outline))
    return 'outline must return path data whose every subpath is closed (ends with Z), with no NaN';
  let ports: unknown = d.ports ?? [];
  if (typeof ports === 'function') {
    try {
      ports = ports(node);
    } catch (e) {
      return `ports threw for a node with no data: ${String(e)}`;
    }
  }
  if (!Array.isArray(ports)) return 'ports must be an array or a function';
  const seen = new Set<string>();
  for (const p of ports) {
    const problem = portProblem(p);
    if (problem) return problem;
    const key = p.name.toLowerCase();
    if (seen.has(key)) return `port name ${p.name} is used twice`;
    seen.add(key);
  }
  return undefined;
}

/** Every problem that keeps `list` from being a host's shapes, each
 *  naming its place in the list: a list that is not an array, a definition
 *  that is not valid, a built-in name, or a name used twice. Empty when the
 *  list can be used. @internal */
export function shapeListProblems(list: unknown): string[] {
  if (list === undefined) return [];
  if (!Array.isArray(list)) return ['shapes must be an array'];
  const out: string[] = [];
  const seen = new Set<unknown>();
  list.forEach((definition: ShapeDefinition, i) => {
    const name = (definition as { name?: unknown } | undefined)?.name;
    const problem =
      typeof name === 'string' && BUILTINS.has(name)
        ? `${name} is a built-in shape; host shapes are named custom:<name>`
        : (shapeProblem(definition) ??
          (seen.has(name) ? `${String(name)} appears twice` : undefined));
    if (problem) out.push(`shapes[${i}]: ${problem}`);
    seen.add(name);
  });
  return out;
}

/** A registry of the built-ins and `list`, which has no problems. */
function makeShapeRegistry(list: readonly ShapeDefinition[]): ShapeRegistry {
  const custom = new Map<string, ShapeDefinition>(list.map(d => [d.name, d]));
  return {
    get(name) {
      if (name === undefined) return RECT;
      return BUILTINS.get(name) ?? custom.get(name) ?? RECT;
    },
    has(name) {
      return BUILTINS.has(name) || custom.has(name);
    },
    names() {
      return [...BUILTIN_SHAPES, ...custom.keys()];
    },
  };
}

const BUILT_IN_ONLY: ShapeRegistry = /* @__PURE__ */ makeShapeRegistry([]);
const MADE = /* @__PURE__ */ new WeakMap<object, ShapeRegistry>();

/**
 * The shapes for a host's list: the built-ins, then `list`, as the
 * drawing steps (`measure`, `buildScene`, `layoutDoc`, `routeDoc`,
 * `createDiagramIndex`) look them up. Every consumer that draws makes it
 * from its `shapes` option; a host calling the steps itself makes it here.
 * The same list gives the same registry, so passing the same array on
 * every render costs nothing; no list, or an empty one, gives the
 * built-ins' own. Throws an error naming every problem when the list
 * cannot be used (see `shapeListProblems`), and makes nothing.
 */
export function shapeRegistry(
  list?: readonly ShapeDefinition[]
): ShapeRegistry {
  if (list === undefined || (Array.isArray(list) && list.length === 0))
    return BUILT_IN_ONLY;
  let made = MADE.get(list);
  if (!made) {
    const problems = shapeListProblems(list);
    if (problems.length) throw definitionsError(problems);
    made = makeShapeRegistry(list);
    MADE.set(list, made);
  }
  return made;
}

/** The error a host sees for definitions that cannot be used. */
export interface DefinitionsError extends Error {
  /** Every problem, each naming the list and the place in it, as
   *  `shapes[1]: outline must be a function`. */
  readonly problems: readonly string[];
}

/** The error for definitions that cannot be used, naming every problem.
 *  @internal */
export function definitionsError(
  problems: readonly string[]
): DefinitionsError {
  return Object.assign(
    new Error(
      `These definitions cannot be used, so none were: ${problems.join('; ')}.`
    ),
    { problems }
  );
}
