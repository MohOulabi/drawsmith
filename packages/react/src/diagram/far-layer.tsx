// The merged drawing of a scene seen from far away (see far.ts), as React
// SVG elements, and the hook that keeps it ready while the view is near
// enough to need it.

import type { Id } from '@drawsmith/core';
import {
  type ItemTags,
  itemAttributes,
  itemRotation,
  type Scene,
  type SceneElement,
  type SceneItem,
} from '@drawsmith/core/svg';
import {
  memo,
  type ReactElement,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  createFarBuilder,
  type FarBuilder,
  type FarChunk,
  type FarDrawing,
} from './far';
import { groupProps, SceneNode } from './scene';

const Chunk = memo(function Chunk(props: { chunk: FarChunk }): ReactElement {
  return (
    <g data-drawsmith-part={props.chunk.part}>
      {props.chunk.paths.map(p => (
        <path
          key={`${p.fill}|${p.stroke}|${p.strokeWidth}|${p.strokeDasharray}|${p.strokeLinecap}|${p.strokeLinejoin}|${p.fillRule}|${p.opacity}`}
          {...p}
        />
      ))}
    </g>
  );
});

/** Element records drawn as SVG, each group's children drawn again only
 *  when they are another list: an item an editor moves by a transform
 *  changes only that transform from frame to frame. */
const Elements = memo(function Elements(props: {
  elements: readonly SceneElement[];
  scope: string;
}): ReactElement {
  const { scope } = props;
  return (
    <>
      {props.elements.map((el, i) => {
        if (el.type !== 'g')
          return (
            // biome-ignore lint/suspicious/noArrayIndexKey: records never reorder
            <SceneNode key={i} el={el} links={false} scope={scope} />
          );
        const { type: _, children, ...rest } = el;
        return (
          // biome-ignore lint/suspicious/noArrayIndexKey: records never reorder
          <g key={i} {...rest}>
            <Elements elements={children} scope={scope} />
          </g>
        );
      })}
    </>
  );
});

/** What the group of an item drawn alone carries: what every writer of
 *  items writes, less the tags but its part, as a chunk says its part.
 *  Nothing in the merged drawing is an element a reader or a stylesheet
 *  finds by kind or id. */
function aloneProps(item: ItemTags): Record<string, string> {
  return groupProps(
    itemAttributes(item).filter(
      ([name]) => name === 'data-drawsmith-part' || !name.startsWith('data-')
    )
  );
}

/** An item's elements, inside the group that turns them when the item is
 *  turned (`itemRotation`), as every writer of items draws them. */
function Turned(props: {
  turn: string | undefined;
  elements: readonly SceneElement[];
  scope: string;
}): ReactElement {
  const inner = <Elements elements={props.elements} scope={props.scope} />;
  return props.turn ? <g transform={props.turn}>{inner}</g> : inner;
}

const Single = memo(function Single(props: {
  item: SceneItem;
  scope: string;
}): ReactElement {
  const { item, scope } = props;
  return (
    <g {...aloneProps(item)}>
      <Turned
        turn={itemRotation(item)}
        elements={item.elements}
        scope={scope}
      />
    </g>
  );
});

const Moved = memo(function Moved(props: {
  kind: SceneItem['kind'];
  part: SceneItem['part'];
  opacity: number | undefined;
  /** The item's turn, as `itemRotation` writes it. */
  turn: string | undefined;
  elements: SceneElement[];
  scope: string;
}): ReactElement {
  const { kind, part, opacity, turn, elements, scope } = props;
  return (
    <g {...aloneProps({ kind, part, opacity })}>
      <Turned turn={turn} elements={elements} scope={scope} />
    </g>
  );
});

/** Props of `FarItems`. */
export interface FarItemsProps {
  drawing: FarDrawing;
  /** The drawing's prefix for gradient ids, as `SceneItems` takes it. */
  paintScope?: string;
}

/**
 * A scene's merged drawing, for a view far enough out that its nodes are
 * only a few pixels across. It carries the class `drawsmith-far`, which the view's
 * stylesheet (`FAR_STYLE`) shows only at level 2, and is hidden from
 * assistive technology: the nodes a keyboard reaches stay in the scene's own
 * items.
 * @internal
 */
export function FarItems(props: FarItemsProps): ReactElement {
  // Ids of its own: the items beside it may hold the same gradient, and
  // whichever layer is hidden must not be the one a path finds first.
  const scope = `${props.paintScope ?? ''}far-`;
  return (
    // biome-ignore lint/a11y/noAriaHiddenOnFocusable: nothing in it takes focus
    <g className='drawsmith-far' aria-hidden='true' pointerEvents='none'>
      {props.drawing.entries.map(e =>
        e.type === 'chunk' ? (
          <Chunk key={e.chunk.key} chunk={e.chunk} />
        ) : e.type === 'item' ? (
          <Single key={e.key} item={e.item} scope={scope} />
        ) : (
          <g key={e.key} transform={e.transform}>
            {e.items.map(m => (
              <Moved
                key={m.key}
                kind={m.kind}
                part={m.part}
                opacity={m.opacity}
                turn={itemRotation(m)}
                elements={m.elements}
                scope={scope}
              />
            ))}
          </g>
        )
      )}
    </g>
  );
}

/** How many items' pieces are worked out per slice of idle time. */
const SLICE = 400;

/** How long the scene must rest before items drawn alone are merged
 *  again, in milliseconds. */
const SETTLE_MS = 400;

/** When a merged drawing is wanted: not at all, ready ahead of need (worked
 *  out between frames), or now (shown, so worked out at once if it must).
 *  @internal */
export type FarWant = 'off' | 'ahead' | 'now';

/**
 * The merged drawing of `scene`, kept while it is wanted. The first time,
 * its pieces are worked out a slice at a time between frames, so making it
 * ahead of need never holds a frame up; each later scene of the diagram
 * shares most of them and is built at once, rebuilding only the chunks
 * whose items changed. Null while not wanted, and while still being worked
 * out ahead of need. `backdrops` are the document's, from `backdropIds`.
 * @internal
 */
export function useFarDrawing(
  scene: Scene | null,
  want: FarWant,
  backdrops?: ReadonlySet<Id>
): FarDrawing | null {
  const builder = useRef<FarBuilder | null>(null);
  builder.current ??= createFarBuilder();
  const b = builder.current;
  const [, wake] = useState(0);
  // Up to a slice of new pieces at once: a scene that changed a little is
  // built straight away.
  const pending =
    want === 'ahead' && scene !== null && !b.prepare(scene, SLICE);

  useEffect(() => {
    if (!pending || !scene) return;
    let alive = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const step = (): void => {
      if (!alive) return;
      if (b.prepare(scene, SLICE)) wake(n => n + 1);
      else timer = setTimeout(step, 0);
    };
    timer = setTimeout(step, 0);
    return () => {
      alive = false;
      if (timer !== undefined) clearTimeout(timer);
    };
  }, [pending, scene, b]);

  const shown = want !== 'off' && !pending ? scene : null;
  const [settled, settle] = useState(0);
  // biome-ignore lint/correctness/useExhaustiveDependencies: settled builds again
  const drawing = useMemo(
    () => (shown ? b.build(shown, backdrops) : null),
    [shown, b, settled, backdrops]
  );
  // Items drawn alone because they changed go back into their chunks once
  // the scene has rested a moment.
  useEffect(() => {
    if (!drawing) return;
    const timer = setTimeout(() => {
      if (b.settle()) settle(n => n + 1);
    }, SETTLE_MS);
    return () => clearTimeout(timer);
  }, [drawing, b]);
  return drawing;
}
