import { DEFAULT_CORNERS, type ShapeCorners } from './corners';
import type { ShapeRegistry } from './registry';
import type { ShapeDefinition } from './types';

/*
 * A registry seen on another corner scale. It lives apart from the registry
 * itself so that layout and routing, which are handed a registry and never
 * make one, do not carry it.
 */

/** The registry each view was made from. */
const BASE = /* @__PURE__ */ new WeakMap<ShapeRegistry, ShapeRegistry>();
/** The views made from each registry, by their corners. */
const VIEWS = /* @__PURE__ */ new WeakMap<
  ShapeRegistry,
  Map<string, ShapeRegistry>
>();

/** `registry` with `corners` handed to every outline and parts call. */
function view(registry: ShapeRegistry, corners: ShapeCorners): ShapeRegistry {
  const bound = new Map<ShapeDefinition, ShapeDefinition>();
  const out: ShapeRegistry = {
    register: d => registry.register(d),
    get(name) {
      const def = registry.get(name);
      let b = bound.get(def);
      if (!b) {
        const { outline, parts } = def;
        b = {
          ...def,
          outline: (w, h, n) => outline(w, h, n, corners),
          ...(parts && { parts: (w, h, n) => parts(w, h, n, corners) }),
        };
        bound.set(def, b);
      }
      return b;
    },
    has: name => registry.has(name),
    names: () => registry.names(),
  };
  BASE.set(out, registry);
  return out;
}

/**
 * The same shapes on another corner scale: pass the theme's `node.radii`.
 * Every outline the result gives (to layout, routing, hit testing, the
 * scene and previews) has those corners, so a renderer that hands the
 * result to each step draws, routes and hits the same outline; the
 * renderers here (`buildScene`, `renderDiagram`, the viewer and the
 * editing session) do. Registering on the result registers on `registry`.
 * Undefined corners, or the default scale, give `registry` itself, and the
 * same corners give the same object each time, so it is safe to call while
 * rendering.
 */
export function withCorners(
  registry: ShapeRegistry,
  corners: ShapeCorners | undefined
): ShapeRegistry {
  const base = BASE.get(registry) ?? registry;
  const scale = { ...DEFAULT_CORNERS, ...corners };
  const key = JSON.stringify(scale);
  if (key === JSON.stringify(DEFAULT_CORNERS)) return base;
  const views = VIEWS.get(base) ?? new Map<string, ShapeRegistry>();
  VIEWS.set(base, views);
  let hit = views.get(key);
  if (!hit) {
    hit = view(base, scale);
    views.set(key, hit);
  }
  return hit;
}
