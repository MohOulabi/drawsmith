import { BUILTIN_SHAPES, type DiagramNode, LIMITS } from '../model';
import { CUSTOM_NAME_RE } from '../schema/patterns';
import { BUILTIN_DEFINITIONS } from './builtins';
import { isClosedPath, portProblem } from './check';
import type { ShapeDefinition, ShapeSize } from './types';

/**
 * A set of shape definitions: the built-ins plus whatever a host registered.
 *
 * Renderers, layout and the router are given a registry rather than reading a
 * global one, so two editors on a page, a server rendering for two tenants,
 * or two copies of the package in one bundle each keep their own custom
 * shapes. `defaultShapeRegistry` exists for apps that need only one.
 */
export interface ShapeRegistry {
  /** Adds a host shape. Throws with a message naming the problem when the
   *  name or the definition is not valid, or the name is taken. Registering
   *  the same definition object again does nothing. */
  register(definition: ShapeDefinition): void;
  /** The definition for a shape name. Never throws: an absent name, or a
   *  name nobody registered, gives `rect`. */
  get(name: string | undefined): ShapeDefinition;
  /** Whether the name is a built-in or registered here. */
  has(name: string): boolean;
  /** Every name, built-ins first, then registered ones in order. */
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

/**
 * Why a definition cannot be registered, or undefined when it can. It calls
 * the definition's functions once at its default size, with a node that has
 * only an id and the shape, to catch outlines that are not closed and ports
 * that break the naming rules.
 */
export function shapeDefinitionProblem(
  definition: ShapeDefinition
): string | undefined {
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

/** A new registry holding the built-in shapes and no others. */
export function createShapeRegistry(): ShapeRegistry {
  const custom = new Map<string, ShapeDefinition>();
  return {
    register(definition) {
      const name = (definition as { name?: unknown } | undefined)?.name;
      if (typeof name === 'string' && BUILTINS.has(name))
        throw new Error(
          `registerShape: ${name} is a built-in shape; host shapes are named custom:<name>`
        );
      const problem = shapeDefinitionProblem(definition);
      if (problem)
        throw new Error(`registerShape(${JSON.stringify(name)}): ${problem}`);
      const existing = custom.get(definition.name);
      if (existing === definition) return;
      if (existing)
        throw new Error(
          `registerShape: ${definition.name} is already registered with another definition`
        );
      custom.set(definition.name, definition);
    },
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

/** A registry for apps that need only one. Anything that draws or routes
 *  takes a registry, so passing this one is a choice, never a hidden
 *  default deep inside. */
export const defaultShapeRegistry: ShapeRegistry =
  /* @__PURE__ */ createShapeRegistry();

/** Registers a host shape, in `registry` or the default one. */
export function registerShape(
  definition: ShapeDefinition,
  registry: ShapeRegistry = defaultShapeRegistry
): void {
  registry.register(definition);
}
