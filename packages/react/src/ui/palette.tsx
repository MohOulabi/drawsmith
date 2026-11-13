/* The shapes to add, from `useShapes`, each drawn from its own outline,
   with a search field that filters them by name. A click arms the canvas
   so the next click there places one, a press and drag brings one in,
   and Enter or Space on the focused shape adds one in the middle of the
   view. The armed shape is the selected option. */

import { svgElementToString } from '@drawsmith/core';
import {
  type NodeSpec,
  type ShapeOption,
  usePlace,
  useShapes,
} from '@drawsmith/react/edit';
import {
  type CSSProperties,
  type KeyboardEvent,
  type ReactElement,
  type ReactNode,
  useId,
  useMemo,
  useRef,
  useState,
} from 'react';
import { isRtl } from './floating';
import { UiIcon } from './icons';
import { useUiLabels } from './labels';
import { classOf, dataOf, type PartClassName } from './parts';

/** The state of one shape in the palette, for `className`, `data-*` and
 *  `renderItem`. */
export interface PaletteItemState {
  /** Armed: the next click on the canvas places it. */
  readonly armed: boolean;
  /** The option the keyboard is on. */
  readonly active: boolean;
}

/** The state of the palette, for `className`. */
export interface PaletteState {
  /** The search leaves nothing. */
  readonly empty: boolean;
}

/** Props of `Palette`. */
export interface PaletteProps {
  /** The shapes to offer, by name, in order. Absent: every shape
   *  `useShapes` offers. */
  shapes?: readonly string[];
  /** What is drawn for one shape, in place of its picture and name. */
  renderItem?: (shape: ShapeOption, state: PaletteItemState) => ReactNode;
  /** The node a shape adds. Absent: a node of that shape. */
  spec?: (shape: ShapeOption) => NodeSpec;
  /** Whether to show the search field. Default true. */
  search?: boolean;
  /** The accessible name. Absent: the kit's `palette` label. */
  label?: string;
  className?: PartClassName<PaletteState>;
  itemClassName?: PartClassName<PaletteItemState>;
  style?: CSSProperties;
}

/** Props of `ShapePicture`. */
export interface ShapePictureProps {
  shape: ShapeOption;
  /** The widest it is drawn, in pixels. Default 28. */
  size?: number;
}

/** A small picture of a shape: the node it adds at its default size,
 *  scaled down whole by the viewBox, its lines kept at the node's width
 *  by the stylesheet's `vector-effect`. */
export function ShapePicture(props: ShapePictureProps): ReactElement {
  const box = props.size ?? 28;
  const { w, h, viewBox, elements } = props.shape.preview;
  const scale = Math.min(box / w, (box * 0.72) / h);
  const markup = elements.map(el => svgElementToString(el)).join('');
  // One object while the markup is the same: React sets innerHTML again
  // for a new object, which would take away the outline a press landed on
  // and with it the click that arms the shape.
  const html = useMemo(() => ({ __html: markup }), [markup]);
  return (
    <svg
      className='drawsmith-ui-shape'
      viewBox={viewBox}
      width={Math.max(4, Math.round(w * scale))}
      height={Math.max(4, Math.round(h * scale))}
      overflow='visible'
      aria-hidden='true'
      focusable='false'
      // The engine's own writer, which escapes any text a part draws.
      // biome-ignore lint/security/noDangerouslySetInnerHtml: see above
      dangerouslySetInnerHTML={html}
    />
  );
}

/** Read by a screen reader, never seen; inline, so it holds without the
 *  stylesheet. */
const HIDDEN: CSSProperties = {
  position: 'absolute',
  width: 1,
  height: 1,
  overflow: 'hidden',
  clip: 'rect(0 0 0 0)',
  whiteSpace: 'nowrap',
};

function matches(shape: ShapeOption, query: string): boolean {
  if (!query) return true;
  const q = query.toLocaleLowerCase();
  return (
    shape.label.toLocaleLowerCase().includes(q) ||
    shape.name.toLocaleLowerCase().includes(q)
  );
}

/**
 * The shapes a host offers for adding nodes to the canvas under the same
 * `EditorRoot`, as a listbox with a search field above it. The listbox is one
 * tab stop: the arrow keys move between shapes (mirrored right to left),
 * Home and End go to the ends, Enter or Space adds the shape in the
 * middle of the view, and Escape lets go of an armed shape.
 */
export function Palette(props: PaletteProps): ReactElement {
  const words = useUiLabels();
  const all = useShapes(props.shapes);
  const { placing, arm, begin, add, cancel } = usePlace();
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const list = useRef<HTMLDivElement>(null);
  const armedAtPress = useRef(false);
  const id = useId();
  const shown = useMemo(
    () => all.filter(s => matches(s, query.trim())),
    [all, query]
  );
  const at = Math.min(active, Math.max(shown.length - 1, 0));
  const specOf = (s: ShapeOption): NodeSpec =>
    props.spec?.(s) ?? { shape: s.name };
  const optionId = (i: number) => `${id}-option-${i}`;
  const empty = shown.length === 0;

  const onListKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const rtl = isRtl(list.current);
    const next = ['ArrowDown', rtl ? 'ArrowLeft' : 'ArrowRight'];
    const prev = ['ArrowUp', rtl ? 'ArrowRight' : 'ArrowLeft'];
    const last = shown.length - 1;
    let to = at;
    if (next.includes(e.key)) to = Math.min(at + 1, last);
    else if (prev.includes(e.key)) to = Math.max(at - 1, 0);
    else if (e.key === 'Home') to = 0;
    else if (e.key === 'End') to = last;
    else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      const shape = shown[at];
      if (shape) add(specOf(shape));
      return;
    } else if (e.key === 'Escape' && placing) {
      e.preventDefault();
      cancel();
      return;
    } else return;
    e.preventDefault();
    setActive(Math.max(to, 0));
  };

  const state: PaletteState = { empty };
  return (
    <div
      className={classOf('drawsmith-ui-palette', props.className, state)}
      {...dataOf(state)}
      style={props.style}
    >
      {props.search === false ? null : (
        <div className='drawsmith-ui-search'>
          <UiIcon name='search' className='drawsmith-ui-search-icon' />
          <input
            type='search'
            className='drawsmith-ui-search-field'
            aria-label={words.search}
            aria-controls={`${id}-list`}
            placeholder={words.searchPlaceholder}
            value={query}
            onChange={e => {
              setQuery(e.target.value);
              setActive(0);
            }}
            onKeyDown={e => {
              if (e.key === 'ArrowDown' && !empty) {
                e.preventDefault();
                list.current?.focus();
              }
            }}
          />
        </div>
      )}
      <div
        ref={list}
        id={`${id}-list`}
        role='listbox'
        aria-label={props.label ?? words.palette}
        aria-orientation='vertical'
        aria-activedescendant={empty ? undefined : optionId(at)}
        tabIndex={empty ? -1 : 0}
        className='drawsmith-ui-palette-list'
        onKeyDown={onListKey}
      >
        {shown.map((shape, i) => {
          const item: PaletteItemState = {
            armed: placing?.shape === shape.name,
            active: i === at,
          };
          return (
            // The listbox has focus and names the option the keyboard is on
            // with aria-activedescendant, so options take no focus and
            // their keys are the listbox's.
            // biome-ignore lint/a11y/useFocusableInteractive: see above
            // biome-ignore lint/a11y/useKeyWithClickEvents: see above
            <div
              key={shape.name}
              id={optionId(i)}
              role='option'
              aria-selected={item.armed}
              data-shape={shape.name}
              {...dataOf(item)}
              className={classOf(
                'drawsmith-ui-palette-item',
                props.itemClassName,
                item
              )}
              onPointerDown={e => {
                if (e.button !== 0) return;
                armedAtPress.current = item.armed;
                setActive(i);
                begin(specOf(shape), e);
              }}
              onClick={() => {
                if (armedAtPress.current) cancel();
                else arm(specOf(shape));
                armedAtPress.current = false;
              }}
            >
              {props.renderItem?.(shape, item) ?? (
                <>
                  <ShapePicture shape={shape} />
                  <span className='drawsmith-ui-palette-label'>
                    {shape.label}
                  </span>
                </>
              )}
            </div>
          );
        })}
      </div>
      {empty ? (
        <p className='drawsmith-ui-palette-empty'>{words.noMatch}</p>
      ) : null}
      <div role='status' style={HIDDEN}>
        {query ? words.shapesShown(shown.length) : ''}
      </div>
    </div>
  );
}
