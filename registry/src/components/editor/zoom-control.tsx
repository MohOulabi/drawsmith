'use client';

import { useAction, useViewport } from '@drawsmith/react/edit';
import * as React from 'react';
import { BarButton } from '@/components/editor/bar-button';
import { useEditorLabels } from '@/components/editor/labels';
import { FitIcon } from '@/components/icons/fit';
import { MagnetIcon } from '@/components/icons/magnet';
import { MinusIcon } from '@/components/icons/minus';
import { PlusIcon } from '@/components/icons/plus';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  Toolbar,
  ToolbarButton,
  ToolbarSeparator,
} from '@/components/ui/toolbar';
import { cn } from '@/lib/utils';

/** The zooms the readout's menu offers. */
export const ZOOM_PRESETS: readonly number[] = [0.5, 0.75, 1, 1.5, 2];

/** The zoom as it is shown, and a menu of zooms and fitting. It reads the
 *  zoom from `useViewport`, which changes when the zoom does and never
 *  while the canvas is panned. */
function ZoomReadout(): React.JSX.Element {
  const words = useEditorLabels();
  const view = useViewport();
  const zoomToSelection = useAction('fitSelection');
  const percent = words.percent(view.zoom);
  // The preset the zoom is at, if any, for the menu's dot.
  const at = ZOOM_PRESETS.find(z => Math.abs(view.zoom - z) < 0.005);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <ToolbarButton
          size='sm'
          data-slot='zoom-readout'
          aria-label={words.zoomLevel(percent)}
          className='h-7 min-w-12 px-1.5 text-meta tabular-nums'
        >
          {percent}
        </ToolbarButton>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        side='top'
        align='center'
        sideOffset={8}
        aria-label={words.zoom}
        className='min-w-44'
      >
        <DropdownMenuRadioGroup
          value={at === undefined ? '' : String(at)}
          onValueChange={value => view.zoomTo(Number(value))}
        >
          {ZOOM_PRESETS.map(z => (
            <DropdownMenuRadioItem key={z} value={String(z)}>
              <span className='tabular-nums'>{words.percent(z)}</span>
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
        <DropdownMenuSeparator />
        <DropdownMenuItem inset onSelect={() => view.fit()}>
          {words.fit}
        </DropdownMenuItem>
        <DropdownMenuItem
          inset
          data-action='fit-selection'
          disabled={!zoomToSelection.enabled}
          aria-keyshortcuts={zoomToSelection.shortcut?.aria}
          onSelect={() => zoomToSelection.run()}
        >
          {zoomToSelection.label}
          {zoomToSelection.shortcut ? (
            <DropdownMenuShortcut>
              {zoomToSelection.shortcut.label}
            </DropdownMenuShortcut>
          ) : null}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** The editor's "Snap" switch, which `EditorShell` provides: whether
 *  drags pull things into line, to the grid, to a sequence diagram's
 *  rows and columns, and how to turn that on or off for the whole
 *  canvas. */
export interface SnapSwitch {
  on: boolean;
  set(on: boolean): void;
}

/** The "Snap" switch the zoom control shows, when its editor offers one. */
export const SnapSwitchContext = React.createContext<SnapSwitch | null>(null);

/** Snapping on or off for the whole canvas, after a rule at the zoom
 *  control's end: while it is off, a drag puts things exactly where they
 *  are taken, as a held Cmd or Ctrl does. */
function SnapToggle(): React.JSX.Element | null {
  const words = useEditorLabels();
  const snap = React.useContext(SnapSwitchContext);
  if (!snap) return null;
  return (
    <>
      <ToolbarSeparator className='mx-0.5 h-5' />
      <BarButton
        data-toggle='snap'
        label={words.snap}
        tooltip='above'
        className='h-7 w-[34px]'
        icon={<MagnetIcon />}
        enabled
        pressed={snap.on}
        onClick={() => snap.set(!snap.on)}
      />
    </>
  );
}

/**
 * The zoom control for the canvas: zoom out, the zoom (a button that
 * opens a menu of zooms, fit and zoom to selection), zoom in and fit, and
 * the "Snap" switch when the editor offers one. It is a
 * small toolbar of its own, floating on the canvas: one tab stop, the
 * arrow keys moving between its buttons.
 */
export function ZoomControl({
  className,
  ...props
}: Omit<React.ComponentProps<typeof Toolbar>, 'children'>): React.JSX.Element {
  const words = useEditorLabels();
  const view = useViewport();
  return (
    <Toolbar
      aria-label={words.zoom}
      data-slot='zoom-control'
      className={cn(
        'min-h-0 gap-0 rounded-soft border border-rule-strong bg-ground-raised p-0.5 px-0.5 text-meta',
        className
      )}
      {...props}
    >
      <BarButton
        data-action='zoom-out'
        label={words.zoomOut}
        tooltip='above'
        className='h-7 w-[34px]'
        icon={<MinusIcon />}
        enabled={view.canZoomOut}
        onClick={() => view.zoomOut()}
      />
      <ZoomReadout />
      <BarButton
        data-action='zoom-in'
        label={words.zoomIn}
        tooltip='above'
        className='h-7 w-[34px]'
        icon={<PlusIcon />}
        enabled={view.canZoomIn}
        onClick={() => view.zoomIn()}
      />
      <BarButton
        data-action='fit'
        label={words.fit}
        tooltip='above'
        className='h-7 w-[34px]'
        icon={<FitIcon />}
        onClick={() => view.fit()}
      />
      <SnapToggle />
    </Toolbar>
  );
}
