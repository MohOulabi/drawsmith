// A scene drawn as React SVG elements. The scene's element records are
// spelled as React attributes already, so each record maps onto an element
// of its own `type` with its other keys as props; nothing here knows what a
// node or an edge looks like.

import type { Id, Rect } from '@drawsmith/core';
import {
  gradientId,
  itemAttributes,
  itemLink,
  itemRotation,
  linkParts,
  runLink,
  type Scene,
  type SceneElement,
  type SceneItem,
  type SceneKind,
  type SceneTextRun,
  scopedPaint,
} from '@drawsmith/core/svg';
import {
  type ComponentType,
  type CSSProperties,
  memo,
  type ReactElement,
  type ReactNode,
  type Ref,
  type SVGProps,
  useId,
} from 'react';
import { clipEdgeElements } from './clip-line';

/** What draws an item's group in place of a plain `<g>`, given the group's
 *  props and the item's id: how a live view adds a host's marks without
 *  the server's markup ever holding a hook.
 *  @internal */
export type ItemGroup = ComponentType<
  SVGProps<SVGGElement> & { itemId: Id | undefined }
>;

/** The font settings every drawing uses: the theme's font, with the
 *  ligatures and contextual forms the text tables do not measure turned
 *  off, and left-to-right as the base direction (right-to-left lines say
 *  so themselves). The same as the SVG string renderer writes.
 *  @internal */
export const SCENE_STYLE: CSSProperties = {
  fontFamily:
    "var(--drawsmith-font, Fustat, 'Inter Arabic', system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif)",
  fontFeatureSettings: "'calt' 0, 'liga' 0",
  direction: 'ltr',
};

/** The attributes of an item's group, as `itemAttributes` gives them, as
 *  the props React takes: the same names, with `class` as `className`.
 *  @internal */
export function groupProps(
  attributes: readonly (readonly [name: string, value: string])[]
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [name, value] of attributes)
    out[name === 'class' ? 'className' : name] = value;
  return out;
}

/** A prefix of the drawing's own for the ids of the gradients it draws
 *  and every reference to them (`SceneItemsProps.paintScope`), made from a
 *  React id, the same on the server and in the page. A server component
 *  may call it, since `useId` is the one hook it has.
 *  @internal */
export function usePaintScope(): string {
  return `drawsmith-${useId().replace(/[^A-Za-z0-9_-]/g, '')}-`;
}

/** Lines under or through words are drawn solid across the letters, as
 *  the SVG string, the PDF and the PNG draw them. */
const SKIP_INK: CSSProperties = { textDecorationSkipInk: 'none' };

/** One run of a line as a `<tspan>`, in its link when it has one and
 *  links are drawn; a run with no look of its own is its bare text. */
function runNode(run: SceneTextRun, i: number, links: boolean): ReactNode {
  const { text, href: _, ...props } = run;
  const linked = runLink(run);
  const href = links ? linked : undefined;
  // A linked run is a tspan of its own whether its link is drawn or not,
  // so a view without links draws the same text elements.
  const styled = Object.keys(props).length > 0 || linked !== undefined;
  if (href === undefined)
    return styled ? (
      <tspan key={i} {...props}>
        {text}
      </tspan>
    ) : (
      text
    );
  return (
    <a key={i} href={href}>
      <tspan {...props}>{text}</tspan>
    </a>
  );
}

/** One element record drawn as the SVG element it names, with its
 *  children. A record of a type not known here draws nothing. Each
 *  `<text>` record in `spaced` has a space before it, outside it, which
 *  draws nothing: a label drawn one line to an element then reads as
 *  words apart where its lines meet, as a check of a named control's
 *  visible text reads it. @internal */
export function SceneNode({
  el,
  spaced,
  links = true,
  scope = '',
}: {
  el: SceneElement;
  spaced?: ReadonlySet<SceneElement> | undefined;
  /** Whether a run's link is drawn as one. Default true. */
  links?: boolean;
  /** The drawing's prefix for gradient ids (`usePaintScope`). */
  scope?: string;
}): ReactElement | null {
  switch (el.type) {
    case 'g': {
      const { type: _, children, ...props } = el;
      return (
        <g {...props}>
          {children.map((child, i) => (
            // Children never reorder: a scene is rebuilt, not edited.
            <SceneNode
              // biome-ignore lint/suspicious/noArrayIndexKey: see above
              key={i}
              el={child}
              spaced={spaced}
              links={links}
              scope={scope}
            />
          ))}
        </g>
      );
    }
    case 'text': {
      const { type: _, text, runs, ...props } = el;
      const lined = el.textDecoration || runs?.some(r => r.textDecoration);
      const line = (
        <text {...props} style={lined ? SKIP_INK : undefined}>
          {runs ? runs.map((r, i) => runNode(r, i, links)) : text}
        </text>
      );
      return spaced?.has(el) ? <> {line}</> : line;
    }
    case 'path': {
      const { type: _, ...props } = el;
      return <path {...props} fill={scopedPaint(props.fill, scope)} />;
    }
    case 'linearGradient': {
      const { type: _, id, children, ...props } = el;
      const scoped = gradientId(id, scope);
      if (scoped === undefined) return null;
      return (
        <linearGradient id={scoped} {...props}>
          {children.map((stop, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: stops never reorder
            <stop key={i} offset={stop.offset} stopColor={stop.stopColor} />
          ))}
        </linearGradient>
      );
    }
    case 'line': {
      const { type: _, ...props } = el;
      return <line {...props} />;
    }
    default:
      return null;
  }
}

/** Props of `SceneItems`. */
export interface SceneItemsProps {
  scene: Scene;
  /** Whether an item with a link (a node's `link`, which the scene
   *  carries on the node's own item) is drawn inside an `<a>`, so it
   *  opens, middle-clicks and focuses like any link. Default true. False
   *  draws the same picture with nothing to follow, for a view where a
   *  press means something else, as in an editor. */
  withLinks?: boolean;
  /** Kinds of item that react to a click, drawn with a pointer cursor. */
  clickable?: readonly SceneKind[];
  /** Whether to paint the background item. Default true. */
  background?: boolean;
  /** Nodes a keyboard reaches, by id, with what a screen reader says for
   *  each. Present: those nodes are focusable (on their link, if they have
   *  one), and every other item is hidden from assistive technology, since
   *  the nodes and the description say what it shows. */
  focus?: ReadonlyMap<Id, SceneFocus>;
  /** Positions in `scene.items` of the items to draw, for a view that
   *  draws only what is in sight. Absent: every item. Items keep their
   *  paint order whatever the order of the set. */
  visible?: ReadonlySet<number>;
  /** Edge items, by position in `scene.items`, to draw cut to `box`: the
   *  same picture inside the box, for lines that reach far outside it. */
  cut?: { box: Rect; items: ReadonlySet<number> };
  /** The item to draw in place of each item, such as one without the
   *  label a host's content replaces. It must give the same object for the
   *  same item, or every item is drawn again. */
  swap?: ((item: SceneItem) => SceneItem) | undefined;
  /** Draws each item's group in place of a plain `<g>`. */
  group?: ItemGroup | undefined;
  /** The prefix before the ids of the gradients the items draw, and in
   *  every reference to them, so two drawings on a page never paint with
   *  each other's (see `SceneGradient`). Absent: the scene's own ids.
   *  `SceneSvg` gives one of its own (`usePaintScope`).
   *  @internal */
  paintScope?: string;
}

/** How one node is reached by keyboard and announced. */
export interface SceneFocus {
  /** What a screen reader says on reaching it. */
  label: string;
  /** 0 for the one node of the diagram in the tab order, -1 for the rest:
   *  a roving focus, so a diagram is one tab stop however many nodes it
   *  has. */
  tabIndex: 0 | -1;
  /** `button` when clicking it does something; `img` otherwise. A node
   *  with a link is a link. */
  role: 'button' | 'img';
}

function itemKey(item: SceneItem, index: number): string {
  return item.id === undefined
    ? `${item.part}:${index}`
    : `${item.part}:${item.kind}:${item.id}`;
}

/** The `<text>` records of `elements` after the first, in the order they
 *  are drawn, that start a line where `name`, the words they are read by,
 *  has a blank: a line that goes on a word broken where it wrapped (or a
 *  line after a hyphen) is left out, so the lines joined read as the name
 *  does. A line not found in the name is taken. None when there is one
 *  line or none, so a label of one line is written as it always was. */
function linesAfterFirst(
  elements: readonly SceneElement[],
  name: string
): ReadonlySet<SceneElement> | undefined {
  const lines: (SceneElement & { type: 'text' })[] = [];
  const walk = (list: readonly SceneElement[]): void => {
    for (const el of list)
      if (el.type === 'text') lines.push(el);
      else if (el.type === 'g') walk(el.children);
  };
  walk(elements);
  if (lines.length < 2) return undefined;
  const spaced = new Set<SceneElement>();
  let at = 0;
  lines.forEach((line, i) => {
    const text = line.text.replace(/\s+/g, ' ').trim();
    const found = text ? name.indexOf(text, at) : -1;
    if (i > 0 && found !== at) spaced.add(line);
    if (found >= 0) at = found + text.length;
  });
  return spaced.size ? spaced : undefined;
}

interface ItemProps {
  item: SceneItem;
  /** A link to open, already checked. */
  href: string | undefined;
  pointer: boolean;
  /** How the item is reached by keyboard, when it is. */
  reach: SceneFocus | undefined;
  /** Hidden from assistive technology. */
  hidden: boolean;
  group: ItemGroup | undefined;
  /** Whether the links of runs of text are drawn as links. */
  links: boolean;
  /** The drawing's prefix for gradient ids. */
  scope: string;
}

/** One item. Memoised, so a view that draws again when the set of items in
 *  sight changes only creates the items that came into it. */
const Item = memo(
  function Item(props: ItemProps): ReactElement {
    const {
      item,
      href,
      pointer,
      reach,
      hidden,
      group: Group,
      links,
      scope,
    } = props;
    // A node a keyboard reaches is named by its words: its lines are kept
    // apart in what it shows, so that name holds them as they read.
    const spaced = reach
      ? linesAfterFirst(item.elements, reach.label)
      : undefined;
    const [inside, outside] =
      href !== undefined ? linkParts(item) : [item.elements, []];
    const turn = itemRotation(item);
    const drawn = (els: readonly SceneElement[]): ReactNode => {
      const nodes = els.map((el, i) => (
        <SceneNode
          // biome-ignore lint/suspicious/noArrayIndexKey: records never reorder
          key={i}
          el={el}
          spaced={spaced}
          links={links}
          scope={scope}
        />
      ));
      return turn === undefined || els.length === 0 ? (
        nodes
      ) : (
        <g transform={turn}>{nodes}</g>
      );
    };
    const children = drawn(inside);
    const safe = href !== undefined;
    // The focusable element carries the name; its drawing is not read.
    // The viewer draws its own ring, which a browser's outline around an
    // SVG element would only double.
    const target = reach && {
      tabIndex: reach.tabIndex,
      'aria-label': reach.label,
      'data-drawsmith-focus': item.id,
      style: { outline: 'none' },
    };
    const group = {
      ...groupProps(itemAttributes(item)),
      'aria-hidden': hidden || undefined,
      ...(target && !safe ? { ...target, role: reach.role } : {}),
      style:
        pointer || (target && !safe)
          ? {
              ...(pointer ? { cursor: 'pointer' } : {}),
              ...(target && !safe ? target.style : {}),
            }
          : undefined,
    };
    const inner = safe ? (
      <>
        <a href={href} {...(target ?? {})}>
          {children}
        </a>
        {drawn(outside)}
      </>
    ) : (
      children
    );
    return Group ? (
      <Group itemId={item.id} {...group}>
        {inner}
      </Group>
    ) : (
      <g {...group}>{inner}</g>
    );
  },
  (a, b) =>
    a.item === b.item &&
    a.href === b.href &&
    a.pointer === b.pointer &&
    a.hidden === b.hidden &&
    a.group === b.group &&
    a.links === b.links &&
    a.scope === b.scope &&
    a.reach?.label === b.reach?.label &&
    a.reach?.tabIndex === b.reach?.tabIndex &&
    a.reach?.role === b.reach?.role
);

/**
 * The items of a scene, in paint order, for use inside an `<svg>` of the
 * host's own. Each item is a `<g>` carrying `data-drawsmith-kind` and `data-drawsmith-id` (and
 * the `drawsmith-<part>` class), as in the SVG string, so a click handler finds
 * what was clicked with `closest('[data-drawsmith-kind]')`.
 */
export function SceneItems(props: SceneItemsProps): ReactElement {
  const { scene, clickable, focus, visible, cut, swap } = props;
  const out: ReactElement[] = [];
  scene.items.forEach((given, index) => {
    if (props.background === false && given.part === 'background') return;
    if (visible && !visible.has(index)) return;
    const item = swap ? swap(given) : given;
    const href = props.withLinks === false ? undefined : itemLink(item);
    const pointer =
      href !== undefined || (clickable?.includes(item.kind) ?? false);
    const reach =
      item.kind === 'node' && item.id !== undefined
        ? focus?.get(item.id)
        : undefined;
    const drawn =
      cut?.items.has(index) && item.kind === 'edge'
        ? { ...item, elements: clipEdgeElements(item.elements, cut.box) }
        : item;
    out.push(
      <Item
        key={itemKey(item, index)}
        item={drawn}
        href={href}
        pointer={pointer}
        reach={reach}
        hidden={focus !== undefined && reach === undefined}
        group={props.group}
        links={props.withLinks !== false}
        scope={props.paintScope ?? ''}
      />
    );
  });
  return <>{out}</>;
}

/** Props of `SceneSvg`. */
export interface SceneSvgProps extends SceneItemsProps {
  /** Classes for the `<svg>`. */
  className?: string;
  /** Styles for the `<svg>`; give it a width or a height to size the
   *  picture, which otherwise takes one canvas unit per pixel. */
  style?: CSSProperties;
  /** The accessible name. Absent: the scene's (`Flowchart`). */
  title?: string;
  ref?: Ref<SVGSVGElement>;
}

/**
 * A scene as a complete `<svg>` element: its `viewBox` is the scene's and
 * it scales like an image, at one canvas unit per pixel unless the page
 * sizes it. Colours come from the page's `theme.css` variables.
 */
export function SceneSvg(props: SceneSvgProps): ReactElement {
  const { scene, className, style, title, ref, ...items } = props;
  const own = usePaintScope();
  const vb = scene.viewBox;
  return (
    <svg
      ref={ref}
      xmlns='http://www.w3.org/2000/svg'
      className={
        className ? `drawsmith-diagram ${className}` : 'drawsmith-diagram'
      }
      viewBox={`${vb.x} ${vb.y} ${vb.w} ${vb.h}`}
      width={vb.w}
      height={vb.h}
      role='img'
      aria-label={title ?? scene.title}
      style={{ ...SCENE_STYLE, ...style }}
    >
      <desc>{scene.description}</desc>
      <SceneItems
        scene={scene}
        {...items}
        paintScope={items.paintScope ?? own}
      />
    </svg>
  );
}
