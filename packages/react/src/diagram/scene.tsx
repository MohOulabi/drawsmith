// A scene drawn as React SVG elements. The scene's element records are
// spelled as React attributes already, so each record maps onto an element
// of its own `type` with its other keys as props; nothing here knows what a
// node or an edge looks like.

import type { Id, Rect } from '@drawsmith/core';
import {
  collectShadows,
  itemAttributes,
  itemLink,
  type Scene,
  type SceneElement,
  type SceneItem,
  type SceneKind,
  type ShadowFilter,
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

/** One element record drawn as the SVG element it names, with its
 *  children. A record of a type not known here draws nothing.
 *  @internal */
export function SceneNode({ el }: { el: SceneElement }): ReactElement | null {
  switch (el.type) {
    case 'g': {
      const { type: _, children, ...props } = el;
      return (
        <g {...props}>
          {children.map((child, i) => (
            // Children never reorder: a scene is rebuilt, not edited.
            // biome-ignore lint/suspicious/noArrayIndexKey: see above
            <SceneNode key={i} el={child} />
          ))}
        </g>
      );
    }
    case 'text': {
      const { type: _, text, ...props } = el;
      return <text {...props}>{text}</text>;
    }
    case 'path': {
      const { type: _, ...props } = el;
      return <path {...props} />;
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
  /**
   * What the ids of the shadow filters start with, which must differ
   * between two drawings on one page. Letters, digits, `-` and `_` only;
   * anything else is dropped. Absent: an id React makes, the same on a
   * server and in the browser. A Server Component gives its own.
   */
  idPrefix?: string | undefined;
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
  /** The id of the filter that draws the item's shadow, which the same
   *  pass over the items wrote. */
  filter: string | undefined;
}

/** One item. Memoised, so a view that draws again when the set of items in
 *  sight changes only creates the items that came into it. */
const Item = memo(
  function Item(props: ItemProps): ReactElement {
    const { item, href, pointer, reach, hidden, group: Group, filter } = props;
    const children: ReactNode = item.elements.map((el, i) => (
      // biome-ignore lint/suspicious/noArrayIndexKey: records never reorder
      <SceneNode key={i} el={el} />
    ));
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
      ...groupProps(itemAttributes(item, filter)),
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
      <a href={href} {...(target ?? {})}>
        {children}
      </a>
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
    a.filter === b.filter &&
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
  return props.idPrefix === undefined ? (
    <NamedItems {...props} />
  ) : (
    <Items {...props} prefix={props.idPrefix} />
  );
}

/** The items under an id of React's own. A component apart, so a caller
 *  that gives a prefix, as a Server Component does, calls no hook. */
function NamedItems(props: SceneItemsProps): ReactElement {
  return <Items {...props} prefix={`drawsmith${useId()}`} />;
}

/**
 * The filters a pass over the items handed out ids for, as the `<defs>`
 * that goes inside the same `<svg>`; nothing when there are none.
 * @internal
 */
export function ShadowDefs(props: {
  filters: readonly ShadowFilter[];
}): ReactElement | null {
  if (props.filters.length === 0) return null;
  return (
    <defs>
      {props.filters.map(f => (
        <filter
          key={f.id}
          id={f.id}
          x={f.x}
          y={f.y}
          width={f.width}
          height={f.height}
        >
          <feDropShadow
            dx={f.dx}
            dy={f.dy}
            stdDeviation={f.stdDeviation}
            floodColor={f.color}
            // In the colours as written, as the SVG string says why.
            colorInterpolationFilters='sRGB'
          />
        </filter>
      ))}
    </defs>
  );
}

/** What an id may hold of a prefix a caller or React gave.
 *  @internal */
export function idSafe(prefix: string): string {
  return prefix.replace(/[^A-Za-z0-9_-]/g, '');
}

function Items(props: SceneItemsProps & { prefix: string }): ReactElement {
  const { scene, clickable, focus, visible, cut, swap } = props;
  const out: ReactElement[] = [];
  /* Each item is asked for its filter as it is written, after any swap,
     and the filters written are the ones asked for: a reference to a
     filter that is not in the page would draw no item at all in Safari. */
  const shadows = collectShadows(idSafe(props.prefix));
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
        filter={shadows.of(drawn.shadow)}
      />
    );
  });
  return (
    <>
      <ShadowDefs filters={shadows.filters} />
      {out}
    </>
  );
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
      <SceneItems scene={scene} {...items} />
    </svg>
  );
}
