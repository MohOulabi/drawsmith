/* Zoom out, the zoom (a button that opens a menu of zooms), zoom in and
   fit, from `useViewport`. The zoom shown re-renders when the zoom
   changes, never while the canvas is panned. */

import { useSelection, useViewport } from '@drawsmith/react/edit';
import {
  type CSSProperties,
  type KeyboardEvent,
  type ReactElement,
  type ReactNode,
  useId,
  useRef,
  useState,
} from 'react';
import { boxOf } from './floating';
import { UiIcon } from './icons';
import { useUiLabels } from './labels';
import { MenuEntry, MenuFrame, MenuSeparator } from './menu';
import { classOf, dataOf, type PartClassName } from './parts';
import { Toolbar, type ToolbarState } from './toolbar';

/** The zooms the menu offers. */
const ZOOMS: readonly number[] = [0.5, 1, 2];

/** The state of the zoom button, for `className` and `data-*`. */
export interface ZoomButtonState {
  readonly open: boolean;
}

/** Props of `ZoomControls`. */
export interface ZoomControlsProps {
  /** Replaces the default controls. */
  children?: ReactNode;
  className?: PartClassName<ToolbarState>;
  /** For the button that shows the zoom. */
  buttonClassName?: PartClassName<ZoomButtonState>;
  style?: CSSProperties;
  /** Which arrow keys move between the controls. Default `horizontal`. */
  orientation?: 'horizontal' | 'vertical';
}

/** Props of `ZoomMenu`. */
export interface ZoomMenuProps {
  className?: PartClassName<ZoomButtonState> | undefined;
}

/** The button that shows the zoom and opens a menu of zooms, for a host
 *  that lays out zoom controls of its own. Put it in a `Toolbar`. */
export function ZoomMenu(props: ZoomMenuProps): ReactElement {
  const view = useViewport();
  const { ids } = useSelection();
  const words = useUiLabels();
  const button = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState<null | 'first' | 'last'>(null);
  const menuId = useId();
  const percent = words.percent(view.zoom);
  const state: ZoomButtonState = { open: open !== null };

  const onKeyDown = (e: KeyboardEvent<HTMLButtonElement>) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      setOpen(e.key === 'ArrowDown' ? 'first' : 'last');
    }
  };
  const near = (z: number) => Math.abs(view.zoom - z) < 0.005;
  return (
    <>
      <button
        ref={button}
        type='button'
        className={classOf(
          'drawsmith-ui-button drawsmith-ui-zoom-level',
          props.className,
          state
        )}
        {...dataOf(state)}
        data-drawsmith-ui-item=''
        tabIndex={-1}
        aria-label={words.zoomLevel(percent)}
        aria-haspopup='menu'
        aria-expanded={open !== null}
        aria-controls={open ? menuId : undefined}
        onClick={() => setOpen(o => (o ? null : 'first'))}
        onKeyDown={onKeyDown}
      >
        {percent}
      </button>
      {open && button.current ? (
        <MenuFrame
          id={menuId}
          label={words.zoom}
          anchor={boxOf(button.current)}
          side='block-end'
          placeKey={open}
          focus={open}
          ignore={button}
          onClose={() => setOpen(null)}
        >
          {ZOOMS.map(z => (
            <MenuEntry
              key={z}
              label={words.percent(z)}
              checked={near(z)}
              onSelect={() => view.zoomTo(z)}
            />
          ))}
          <MenuSeparator />
          <MenuEntry
            label={words.fit}
            icon={<UiIcon name='fit' />}
            onSelect={() => view.fit()}
          />
          <MenuEntry
            label={words.fitSelection}
            disabled={ids.length === 0}
            onSelect={() => view.fitSelection()}
          />
        </MenuFrame>
      ) : null}
    </>
  );
}

/**
 * Zoom controls for the canvas under the same `EditorRoot`: zoom out, the zoom
 * (a button that opens a menu of 50%, 100%, 200%, fit and fit selection),
 * zoom in and fit. They are a toolbar of their own: one tab stop, the
 * arrow keys moving between them.
 */
export function ZoomControls(props: ZoomControlsProps): ReactElement {
  const view = useViewport();
  const words = useUiLabels();
  return (
    <Toolbar
      label={words.zoom}
      className={state => classOf('drawsmith-ui-zoom', props.className, state)}
      {...(props.style ? { style: props.style } : {})}
      {...(props.orientation ? { orientation: props.orientation } : {})}
    >
      {props.children ?? (
        <>
          <Toolbar.Item
            label={words.zoomOut}
            icon={<UiIcon name='zoomOut' />}
            disabled={!view.canZoomOut}
            onClick={() => view.zoomOut()}
          />
          <ZoomMenu className={props.buttonClassName} />
          <Toolbar.Item
            label={words.zoomIn}
            icon={<UiIcon name='zoomIn' />}
            disabled={!view.canZoomIn}
            onClick={() => view.zoomIn()}
          />
          <Toolbar.Item
            label={words.fit}
            icon={<UiIcon name='fit' />}
            onClick={() => view.fit()}
          />
        </>
      )}
    </Toolbar>
  );
}
