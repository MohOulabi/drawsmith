// A scene drawn as React SVG elements. The scene's element records are
// spelled as React attributes already, so each record maps onto an element
// of its own `type` with its other keys as props; nothing here knows what a
// node or an edge looks like.

import type { Id } from '@drawsmith/core';
import type {
  Scene,
  SceneElement,
  SceneItem,
  SceneKind,
} from '@drawsmith/core/svg';
import type { CSSProperties, ReactElement, ReactNode, Ref } from 'react';

/** The font settings every drawing uses: the theme's font, with the
 *  ligatures and contextual forms the text tables do not measure turned
 *  off, and left-to-right as the base direction (right-to-left lines say
 *  so themselves). The same as the SVG string renderer writes. */
export const SCENE_STYLE: CSSProperties = {
  fontFamily:
    "var(--ds-font, 'Inter Arabic', Inter, system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif)",
  fontFeatureSettings: "'calt' 0, 'liga' 0",
  direction: 'ltr',
};

/** Whether a link is one a page can open safely: http, https, mailto, or a
 *  relative reference. `coerceDoc` already drops anything else; this is a
 *  second guard for scenes built by hand. */
export function isSafeLink(href: string): boolean {
  const scheme = /^\s*([a-z][a-z0-9+.-]*):/i.exec(href);
  return !scheme || /^(https?|mailto)$/i.test(scheme[1] ?? '');
}

function SceneNode({ el }: { el: SceneElement }): ReactElement {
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
  }
}

/** Props of `SceneItems`. */
export interface SceneItemsProps {
  scene: Scene;
  /** Links to open from nodes, by node id. A node with one is drawn inside
   *  an `<a>`, so it opens, middle-clicks and focuses like any link. */
  links?: ReadonlyMap<Id, string>;
  /** Kinds of item that react to a click, drawn with a pointer cursor. */
  clickable?: readonly SceneKind[];
  /** Whether to paint the background item. Default true. */
  background?: boolean;
  /** Nodes a keyboard reaches, by id, with what a screen reader says for
   *  each. Present: those nodes are focusable (on their link, if they have
   *  one), and every other item is hidden from assistive technology, since
   *  the nodes and the description say what it shows. */
  focus?: ReadonlyMap<Id, SceneFocus>;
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

/**
 * The items of a scene, in paint order, for use inside an `<svg>` of the
 * host's own. Each item is a `<g>` carrying `data-kind` and `data-id` (and
 * the `ds-<part>` class), as in the SVG string, so a click handler finds
 * what was clicked with `closest('[data-kind]')`.
 */
export function SceneItems(props: SceneItemsProps): ReactElement {
  const { scene, links, clickable, focus } = props;
  const items =
    props.background === false
      ? scene.items.filter(i => i.part !== 'background')
      : scene.items;
  return (
    <>
      {items.map((item, index) => {
        const children: ReactNode = item.elements.map((el, i) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: records never reorder
          <SceneNode key={i} el={el} />
        ));
        const href =
          item.kind === 'node' && item.id !== undefined
            ? links?.get(item.id)
            : undefined;
        const safe = href !== undefined && isSafeLink(href);
        const pointer = safe || (clickable?.includes(item.kind) ?? false);
        const reach =
          item.kind === 'node' && item.id !== undefined
            ? focus?.get(item.id)
            : undefined;
        // The focusable element carries the name; its drawing is not read.
        // The viewer draws its own ring, which a browser's outline around
        // an SVG element would only double.
        const target = reach && {
          tabIndex: reach.tabIndex,
          'aria-label': reach.label,
          'data-focus': item.id,
          style: { outline: 'none' },
        };
        return (
          <g
            key={itemKey(item, index)}
            className={`ds-${item.part}`}
            data-kind={item.kind}
            data-id={item.id}
            aria-hidden={focus && !reach ? true : undefined}
            {...(target && !safe ? { ...target, role: reach.role } : {})}
            style={
              pointer || (target && !safe)
                ? {
                    ...(pointer ? { cursor: 'pointer' } : {}),
                    ...(target && !safe ? target.style : {}),
                  }
                : undefined
            }
          >
            {safe ? (
              <a href={href} {...(target ?? {})}>
                {children}
              </a>
            ) : (
              children
            )}
          </g>
        );
      })}
    </>
  );
}

/** Props of `SceneSvg`. */
export interface SceneSvgProps extends SceneItemsProps {
  className?: string;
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
      className={className ? `ds-diagram ${className}` : 'ds-diagram'}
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
