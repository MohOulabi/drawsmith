import { cosSin, normalAngle } from '../../geometry/angle';
import { shadowLooks } from '../../theme/shadows';
import type { Theme } from '../../theme/theme';
import { elementExtent, emptyExtent, IDENTITY } from '../extent';
import { fmt } from '../format';
import { isShadowCopies, SHADOW_COPIES_CLASS } from './copies';
import type {
  SceneElement,
  SceneGroup,
  SceneItem,
  ScenePath,
  SceneShadow,
} from './types';

/*
 * Shadows in a scene. The builder puts the theme's shadow on an item as a
 * record, and here, once the scene is otherwise finished, the shadow is
 * drawn into the item as a group of faint copies of its outline, under
 * its own elements: each copy moved by the shadow's offset, grown by a
 * stroke of rising width, and faded by `fill-opacity` and
 * `stroke-opacity`. No filter: a browser redraws a filtered group whole
 * at every pan and zoom, and copies are plain paths every writer draws
 * with no code of its own.
 *
 * Only the outline casts: the paths a shape paints as its body, or for an
 * item a shape did not draw, its filled paths. Words, icons and the lines
 * inside a shape do not. An item with no outline that has a width and a
 * height gets no shadow at all.
 *
 * The copies are not part of the item for measuring: their group carries
 * the class `drawsmith-shadow-copies` and the attribute
 * `data-drawsmith-shadow-copies`, and `isShadowCopies` is the one test a
 * reader of an item's elements makes.
 */

/** How many copies a shadow is drawn with: one per `per` units of blur,
 *  rounded, and from `least` to `most`; a hard shadow (blur 0) is one. */
export const SHADOW_COPIES: {
  readonly per: number;
  readonly least: number;
  readonly most: number;
} = { per: 2, least: 3, most: 8 };

/** How many copies draw a shadow of blur radius `blur`. */
export function shadowCopyCount(blur: number): number {
  if (!(blur > 0)) return 1;
  const { per, least, most } = SHADOW_COPIES;
  return Math.min(most, Math.max(least, Math.round(blur / per)));
}

/** The theme's shadow `name` as an item carries it, or undefined when the
 *  theme draws none of that name. */
export function sceneShadow(
  theme: Theme,
  name: string | undefined
): SceneShadow | undefined {
  if (name === undefined) return undefined;
  for (const [n, look] of shadowLooks(theme))
    if (n === name)
      return {
        name,
        x: look.x,
        y: look.y,
        blur: look.blur,
        color: `var(--drawsmith-shadow-${name},${look.light})`,
      };
  return undefined;
}

/** How far `shadow`'s ink reaches past what casts it on each side: as far
 *  as it is moved, and one and a half times its blur radius. */
export function shadowReach(shadow: Pick<SceneShadow, 'x' | 'y' | 'blur'>): {
  left: number;
  top: number;
  right: number;
  bottom: number;
} {
  const far = 1.5 * shadow.blur;
  return {
    left: Math.max(0, far - shadow.x),
    top: Math.max(0, far - shadow.y),
    right: Math.max(0, far + shadow.x),
    bottom: Math.max(0, far + shadow.y),
  };
}

/* The normal distribution's upper tail, Φ(-x), by Abramowitz and Stegun
   7.1.26 (error under 1.5e-7). Only arithmetic and `Math.exp`. */
function upperTail(x: number): number {
  const z = Math.abs(x) / Math.SQRT2;
  const t = 1 / (1 + 0.3275911 * z);
  const erfc =
    t *
    (0.254829592 +
      t *
        (-0.284496736 +
          t * (1.421413741 + t * (-1.453152027 + t * 1.061405429)))) *
    Math.exp(-z * z);
  const tail = erfc / 2;
  return x >= 0 ? tail : 1 - tail;
}

/**
 * How far each copy is grown and how opaque it is drawn, for `shadow`
 * cast in a colour whose alpha is `strength` by a path whose stroke is
 * `line` wide. The first copy is the path itself, filled; the others are
 * its edge alone, stroked `line` and twice their growth wide, the last
 * grown by two and a half deviations (a deviation is half the blur
 * radius) and the rest evenly between, so no point is painted twice by
 * one copy. A point between two copies' reach is covered by the copies
 * that reach it, laid over one another, and their opacities are chosen
 * so that what they make there is the blurred shadow's strength a third
 * of the way out across that band, where most of its ink is, counted
 * from the outside of the path's stroke as the blur is. Inside the path,
 * where the shadow shows only as far as it is moved, the fill and the
 * copies grown that far make its strength halfway into that strip. They are solved for the colour's
 * own alpha: copies of a faint colour add up almost as their sum, so a
 * faint colour matches the blur band by band, and a stronger one, laid
 * over itself, comes out a little fainter. A hard shadow is one copy.
 */
export function shadowCopySteps(
  shadow: Pick<SceneShadow, 'x' | 'y' | 'blur'>,
  strength: number,
  line = 0
): { grow: number; opacity: number }[] {
  const steps = shadowCopyCount(shadow.blur);
  if (steps === 1) return [{ grow: 0, opacity: 1 }];
  const sigma = shadow.blur / 2;
  const edge = Math.max(0, line) / 2;
  const grow = Array.from(
    { length: steps },
    (_, j) => (2.5 * sigma * j) / (steps - 1)
  );
  /* How far out from the path each copy reaches. */
  const reach = grow.map((g, j) => (j === 0 ? 0 : edge + g));
  const moved = Math.sqrt(shadow.x * shadow.x + shadow.y * shadow.y);
  /* target[j]: what the copies from j on make where only they reach. */
  const target = reach.map((r, j) =>
    j === 0
      ? 1 - upperTail(moved / 2 / sigma)
      : upperTail(((reach[j - 1] as number) * 2 + r) / 3 / sigma - edge / sigma)
  );
  const c = Math.min(1, Math.max(0, strength));
  /* What is left to make where `here` is wanted over a layer that makes
     `under`, as one layer laid over the other. */
  const share = (here: number, under: number): number =>
    c < 1e-6 ? here - under : (1 - (1 - c * here) / (1 - c * under)) / c;
  const opacity = grow.map((_, j) =>
    j === 0 ? 0 : share(target[j] as number, target[j + 1] ?? 0)
  );
  /* Inside, a grown copy's stroke reaches only as deep as it is grown,
     so the strip the shadow shows in is covered by the fill and by the
     copies grown at least as far as the shadow is moved: the fill makes
     up the rest. */
  let sum = 0;
  let left = 1;
  for (let j = 1; j < steps; j++)
    if ((reach[j] as number) >= moved) {
      sum += opacity[j] as number;
      left *= 1 - c * (opacity[j] as number);
    }
  const inside = target[0] as number;
  const fill = c < 1e-6 ? inside - sum : (1 - (1 - c * inside) / left) / c;
  opacity[0] = Math.min(1, Math.max(0, fill));
  return grow.map((g, j) => ({ grow: g, opacity: opacity[j] as number }));
}

/** The alpha of a hex colour, 1 for one without. */
function alphaOf(hex: string): number {
  const h = hex.slice(1);
  if (h.length === 4) return Number.parseInt(h[3] + h[3], 16) / 255;
  if (h.length === 8) return Number.parseInt(h.slice(6), 16) / 255;
  return 1;
}

/** The weaker alpha the theme gives the shadow `name` in its two modes:
 *  what its copies are solved for. 1 for a name the theme lacks. */
function strengthOf(theme: Theme | undefined, name: string): number {
  if (theme)
    for (const [n, look] of shadowLooks(theme))
      if (n === name) return Math.min(alphaOf(look.light), alphaOf(look.dark));
  return 1;
}

/** Whether a path is part of its item's outline: one tagged `outline`
 *  where the item has any (a shape's body), else any filled path (a
 *  frame's or a band's body, a shape drawn solid such as a start disc, or
 *  one a host's transform drew). */
function casts(el: ScenePath, tagged: boolean): boolean {
  if (tagged)
    return el['data-drawsmith-piece']?.split(' ').includes('outline') === true;
  return el.fill !== 'none' && el.fill !== 'transparent';
}

function isIcon(el: SceneGroup): boolean {
  return el.className === 'drawsmith-icon';
}

/** Whether any path in `elements`, outside icons, is tagged `outline`. */
function hasTagged(elements: readonly SceneElement[]): boolean {
  for (const el of elements) {
    if (
      el.type === 'path' &&
      el['data-drawsmith-piece']?.split(' ').includes('outline')
    )
      return true;
    if (el.type === 'g' && !isIcon(el) && hasTagged(el.children)) return true;
  }
  return false;
}

/**
 * The outline of `elements`, as the same tree with only the paths that
 * cast (each as the path itself, with the opacity it is drawn at inside
 * the item) and the groups round them, which keep their transforms.
 */
type Outline = (
  | { type: 'path'; path: ScenePath; opacity: number }
  | { type: 'g'; transform: string | undefined; children: Outline }
)[];

function outlineOf(
  elements: readonly SceneElement[],
  tagged: boolean,
  opacity: number
): Outline {
  const out: Outline = [];
  for (const el of elements) {
    if (el.type === 'path') {
      if (casts(el, tagged))
        out.push({
          type: 'path',
          path: el,
          opacity: opacity * (el.opacity ?? 1),
        });
    } else if (el.type === 'g' && !isIcon(el) && !isShadowCopies(el)) {
      const children = outlineOf(
        el.children,
        tagged,
        opacity * (el.opacity ?? 1)
      );
      if (children.length === 0) continue;
      if (el.transform === undefined) out.push(...children);
      else out.push({ type: 'g', transform: el.transform, children });
    }
  }
  return out;
}

/** The outline's paths as drawn, for measuring it. */
function bare(outline: Outline): SceneElement[] {
  return outline.map(o =>
    o.type === 'path'
      ? o.path
      : {
          type: 'g',
          ...(o.transform ? { transform: o.transform } : {}),
          children: bare(o.children),
        }
  );
}

/**
 * The copies of one outline path, one per step: the first the path as it
 * is drawn, in the shadow's colour (filled without its stroke when it is
 * filled, so no point is painted twice), the others its edge alone,
 * stroked as wide as the path's own stroke and twice the growth.
 */
function copiesOf(
  path: ScenePath,
  opacity: number,
  color: string,
  stepsFor: Steps
): ScenePath[] {
  const filled = path.fill !== 'none';
  const line = path.stroke !== 'none' ? (path.strokeWidth ?? 1) : 0;
  const steps = stepsFor(line);
  const hard = steps.length === 1;
  const out: ScenePath[] = [];
  steps.forEach((step, j) => {
    const o = Math.round(step.opacity * opacity * 100) / 100;
    if (!(o > 0)) return;
    const fill = j === 0 && filled;
    /* A hard shadow is the whole outline at full strength, stroke and
       all; a soft one's first copy is the fill alone. */
    const width =
      fill && !hard ? 0 : Math.round((line + 2 * step.grow) * 100) / 100;
    if (!fill && !(width > 0)) return;
    out.push({
      type: 'path',
      d: path.d,
      fill: fill ? color : 'none',
      ...(fill && path.fillRule ? { fillRule: path.fillRule } : {}),
      stroke: width > 0 ? color : 'none',
      ...(width > 0
        ? { strokeWidth: width, strokeLinejoin: 'round' as const }
        : {}),
      ...(fill && o < 1 ? { fillOpacity: o } : {}),
      ...(width > 0 && o < 1 ? { strokeOpacity: o } : {}),
    });
  });
  return out;
}

/** The steps for a path whose stroke is as wide as given. */
type Steps = (line: number) => readonly { grow: number; opacity: number }[];

function drawn(outline: Outline, color: string, steps: Steps): SceneElement[] {
  const out: SceneElement[] = [];
  for (const o of outline)
    if (o.type === 'path')
      out.push(...copiesOf(o.path, o.opacity, color, steps));
    else {
      const children = drawn(o.children, color, steps);
      if (children.length > 0)
        out.push({
          type: 'g',
          ...(o.transform ? { transform: o.transform } : {}),
          children,
        });
    }
  return out;
}

/** The parts that draw an element's body, the only ones that cast. */
const BODIES = new Set(['node', 'band', 'frame', 'collapsed']);

/**
 * How far the copies are moved among the item's elements. A turned item's
 * elements are drawn turned, its copies with them, so the offset is turned
 * back by the item's angle: after the turn the copies land the shadow's
 * `x`, `y` away on the page, and a shadow falls the same way under every
 * node, turned or not. The grown copies themselves turn with the shape.
 */
function offsetOf(item: SceneItem, shadow: SceneShadow): [number, number] {
  const r = item.rotation;
  if (!r || normalAngle(r.angle) === 0) return [shadow.x, shadow.y];
  const [c, s] = cosSin(r.angle);
  return [c * shadow.x + s * shadow.y + 0, -s * shadow.x + c * shadow.y + 0];
}

/** `item` with its shadow drawn, or undefined when it has nothing to cast
 *  one from. */
function cast(
  item: SceneItem,
  shadow: SceneShadow,
  theme: Theme | undefined
): SceneItem | undefined {
  if (!BODIES.has(item.part)) return undefined;
  const elements = item.elements;
  const outline = outlineOf(elements, hasTagged(elements), 1);
  const e = emptyExtent();
  for (const el of bare(outline)) elementExtent(e, el, IDENTITY);
  if (!(e.x1 - e.x0 >= 0.01 && e.y1 - e.y0 >= 0.01)) return undefined;
  const strength = strengthOf(theme, shadow.name);
  const known = new Map<number, ReturnType<Steps>>();
  const steps: Steps = line => {
    let made = known.get(line);
    if (!made) {
      made = shadowCopySteps(shadow, strength, line);
      known.set(line, made);
    }
    return made;
  };
  const children = drawn(outline, shadow.color, steps);
  if (children.length === 0) return undefined;
  const [dx, dy] = offsetOf(item, shadow);
  const group: SceneGroup = {
    type: 'g',
    className: SHADOW_COPIES_CLASS,
    'data-drawsmith-shadow-copies': shadow.name,
    ...(dx !== 0 || dy !== 0
      ? { transform: `translate(${fmt(dx)} ${fmt(dy)})` }
      : {}),
    pointerEvents: 'none',
    children,
  };
  return { ...item, elements: [group, ...elements] };
}

/**
 * `items` with every shadow drawn into its item as copies of the item's
 * outline, first among its elements, and the shadow taken off the items
 * that have no outline to cast one from, and off a part that draws no
 * element's body (a line, its labels, a title), which a transform may
 * have given one. The same array when no item has
 * a shadow, and the same item wherever nothing changes: an item drawn
 * already is left as it is. The builder runs it on every scene it makes,
 * after `transformScene`, so a host's transform never meets the copies.
 * @internal
 */
export function castShadows(items: SceneItem[], theme?: Theme): SceneItem[] {
  if (!items.some(item => item.shadow)) return items;
  let changed = false;
  const out = items.map(item => {
    const shadow = item.shadow;
    if (!shadow || !Array.isArray(item.elements)) return item;
    if (isShadowCopies(item.elements[0])) return item;
    changed = true;
    const drawnItem = cast(item, shadow, theme);
    if (drawnItem) return drawnItem;
    const { shadow: _, ...plain } = item;
    return plain;
  });
  return changed ? out : items;
}
