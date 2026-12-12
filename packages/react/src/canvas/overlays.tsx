// What a host changes of what the canvas draws over the diagram. Each
// overlay is a component (`Canvas.Selection`, `Canvas.ConnectPoints` and
// the rest) that goes inside `<Canvas>` and draws nothing itself: it says
// one change to the default. `show={false}` removes the overlay,
// `className` adds a class to everything it draws, and a function as its
// child draws each item in place of the library's look. An overlay no
// component names is drawn as it always is, one a later release adds
// included.

import type { OverlayName } from '@drawsmith/dom/edit';
import type * as Looks from '@drawsmith/dom/overlay';
import {
  type Context,
  createContext,
  type ReactElement,
  type ReactNode,
  useContext,
  useLayoutEffect,
  useRef,
} from 'react';

/** What every item a host's function is given carries besides its own
 *  data. */
export interface OverlayItem extends Looks.OverlayItem {
  /** The library's own look for this item. Return it to keep it. */
  default: ReactElement;
}

/** An item of `@drawsmith/dom/overlay` with the library's look as an
 *  element. */
type WithDefault<T> = T & { default: ReactElement };

/** The states of a handle a pointer takes. Each is also a word in the
 *  item's `data-drawsmith-state`. */
export type HandleState = Looks.HandleState;

/** One outline `Canvas.Selection` draws: round a selected element, the
 *  element under the pointer, the group the selection is inside, or the
 *  element a walk by key reached. A node, a group and a region have a
 *  `box`, drawn from its own corner and turned by `angle`; an edge has
 *  `points`. */
export type SelectionItem = WithDefault<Looks.SelectionItem>;

/** The selected row of a table or a class box, drawn from its band's own
 *  corner and turned with the node. */
export type SelectedRowItem = WithDefault<Looks.SelectedRowItem>;

/** The selection rectangle, drawn from its own corner. */
export type MarqueeItem = WithDefault<Looks.MarqueeItem>;

/** One guide of a snap that holds, in canvas units. */
export type GuideItem = WithDefault<Looks.GuideItem>;

/** One resize handle. */
export type ResizeHandleItem = WithDefault<Looks.ResizeHandleItem>;

/** The handle that turns the selected node. */
export type RotateHandleItem = WithDefault<Looks.RotateHandleItem>;

/** One handle of the selected line: at an end, at a bend, at the middle
 *  of a segment, or the mark of a label placed by hand. */
export type LineHandleItem = WithDefault<Looks.LineHandleItem>;

/** One point a line starts from or lands on. */
export type ConnectPointItem = WithDefault<Looks.ConnectPointItem>;

/** One thing drawn while a line is drawn or moved. */
export type ConnectPreviewItem = WithDefault<Looks.ConnectPreviewItem>;

/** What a drag would drop into (drawn from its own corner), the gap it
 *  would go into, or the bar where it stops. */
export type DropMarkItem = WithDefault<Looks.DropMarkItem>;

/** What is being placed or dragged in, drawn from its box's own corner
 *  and turned with it. */
export type GhostItem = WithDefault<Looks.GhostItem>;

/** One region shown, drawn from its box's own corner. */
export type RegionItem = WithDefault<Looks.RegionItem>;

/** One handle a diagram kind shows by one of its things. */
export type KindHandleItem = WithDefault<Looks.KindHandleItem>;

/** The words by the pointer, drawn about the pointer. */
export type HintItem = WithDefault<Looks.HintItem>;

/** Where a long press took effect. */
export type HoldRingItem = WithDefault<Looks.HoldRingItem>;

/** The item each overlay's function is given, by the overlay's name. */
export interface OverlayItems {
  selection: SelectionItem;
  selectedRow: SelectedRowItem;
  marquee: MarqueeItem;
  guides: GuideItem;
  resizeHandles: ResizeHandleItem;
  rotateHandle: RotateHandleItem;
  lineHandles: LineHandleItem;
  connectPoints: ConnectPointItem;
  connectPreview: ConnectPreviewItem;
  dropMarks: DropMarkItem;
  ghost: GhostItem;
  regions: RegionItem;
  kindHandles: KindHandleItem;
  hint: HintItem;
  holdRing: HoldRingItem;
}

/** An overlay of the canvas: one the session works out, or the status
 *  region, which is the canvas's own. */
export type CanvasOverlayName = OverlayName | 'status';

/** Props of an overlay that only shows or hides and takes a class
 *  (`Canvas.TextField`, `Canvas.Status`). */
export interface OverlaySwitchProps {
  /** False removes the overlay: it is not drawn, the session does not
   *  work it out, and it takes no press. Default true. */
  show?: boolean;
  /** A class for everything the overlay draws, beside the library's. */
  className?: string;
}

/** Props of an overlay whose look a host may replace. */
export interface OverlayProps<Item> extends OverlaySwitchProps {
  /** Draws one item in place of the library's look. The canvas puts
   *  what it returns in a group of its own at the item's place, with the
   *  overlay's name, its state words and `className`, so nothing has to
   *  be spread on it, and the press, the area it is found in, the keys
   *  and what is said stay the library's. Return `item.default` to keep
   *  the library's look for that item. */
  children?: (item: Item) => ReactNode;
}

/** What a host said of one overlay's look. */
export interface OverlayLook<Item> {
  className?: string | undefined;
  render?: ((item: Item) => ReactNode) | undefined;
}

/** What a host said of every overlay it named. */
export type OverlayLooks = {
  readonly [K in keyof OverlayItems]?: OverlayLook<OverlayItems[K]>;
} & {
  readonly textField?: OverlayLook<never>;
  readonly status?: OverlayLook<never>;
  /** The overlays removed. */
  readonly off?: ReadonlySet<CanvasOverlayName>;
};

interface Setting {
  show: boolean;
  className: string | undefined;
  render: unknown;
}

/** What the components inside one canvas said, for the canvas to read. */
export interface OverlaySettings {
  set(name: CanvasOverlayName, by: object, setting: Setting): void;
  remove(name: CanvasOverlayName, by: object): void;
  subscribe(listener: () => void): () => void;
  /** The same object until something said changes. */
  get(): OverlayLooks;
}

const NOTHING_SAID: OverlayLooks = {};

/** An empty record of what overlay components say. */
export function createOverlaySettings(): OverlaySettings {
  /** For each overlay, who spoke, the last to arrive last. */
  const said = new Map<CanvasOverlayName, Map<object, Setting>>();
  const listeners = new Set<() => void>();
  let looks: OverlayLooks = NOTHING_SAID;

  function changed(): void {
    const next: Record<string, OverlayLook<never>> = {};
    const off = new Set<CanvasOverlayName>();
    for (const [name, by] of said) {
      const last = [...by.values()].at(-1);
      if (!last) continue;
      if (!last.show) off.add(name);
      next[name] = {
        className: last.className,
        render: last.render as OverlayLook<never>['render'],
      };
    }
    looks = said.size === 0 ? NOTHING_SAID : { ...next, off };
    for (const fn of listeners) fn();
  }

  return {
    set(name, by, setting) {
      let who = said.get(name);
      const was = who?.get(by);
      if (
        was &&
        was.show === setting.show &&
        was.className === setting.className &&
        was.render === setting.render
      )
        return;
      if (!who) {
        who = new Map();
        said.set(name, who);
      }
      who.set(by, setting);
      changed();
    },
    remove(name, by) {
      const who = said.get(name);
      if (!who?.delete(by)) return;
      if (who.size === 0) said.delete(name);
      changed();
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    get: () => looks,
  };
}

/** The settings of the canvas a component is inside. */
export const OverlaySettingsContext: Context<OverlaySettings | null> =
  createContext<OverlaySettings | null>(null);

/** The overlays that are off, as the session's `overlays` takes them:
 *  the same string for the same answer. */
export function offOverlays(looks: OverlayLooks): string {
  return [...(looks.off ?? [])].sort().join(' ');
}

/** Says one change to overlay `name` for the component `display`, which
 *  draws nothing. */
function useSaid(
  name: CanvasOverlayName,
  display: string,
  props: OverlaySwitchProps & { children?: unknown }
): null {
  const settings = useContext(OverlaySettingsContext);
  if (!settings) throw new Error(`<Canvas.${display}> goes inside <Canvas>.`);
  const by = useRef({}).current;
  const { show, className, children } = props;
  // Before the canvas's own effects, so a session starts with what is
  // said here.
  useLayoutEffect(() => {
    settings.set(name, by, {
      show: show !== false,
      className,
      render: typeof children === 'function' ? children : undefined,
    });
  }, [settings, name, by, show, className, children]);
  useLayoutEffect(() => () => settings.remove(name, by), [settings, name, by]);
  return null;
}

/** The outline round each selected element, the element under the
 *  pointer, the entered group and the element a walk by key reached. */
function Selection(props: OverlayProps<SelectionItem>): null {
  return useSaid('selection', 'Selection', props);
}

/** The band over the selected row of a table or a class box. Removed, a
 *  row is still selected by a click and worked on by keys, and the
 *  status region still says it. */
function SelectedRow(props: OverlayProps<SelectedRowItem>): null {
  return useSaid('selectedRow', 'SelectedRow', props);
}

/** The selection rectangle. Removed, a drag still selects. */
function Marquee(props: OverlayProps<MarqueeItem>): null {
  return useSaid('marquee', 'Marquee', props);
}

/** The lines and markers of a snap that holds. Removed, a drag still
 *  snaps: `snapping` turns that off. */
function Guides(props: OverlayProps<GuideItem>): null {
  return useSaid('guides', 'Guides', props);
}

/** The handles that resize. Removed, the pointer resizes nothing and the
 *  keys still do. The box round several selected stays the library's. */
function ResizeHandles(props: OverlayProps<ResizeHandleItem>): null {
  return useSaid('resizeHandles', 'ResizeHandles', props);
}

/** The handle that turns the selected node. */
function RotateOverlay(props: OverlayProps<RotateHandleItem>): null {
  return useSaid('rotateHandle', 'RotateHandle', props);
}

/** The selected line's end handles, bend handles and the mark of a label
 *  placed by hand. */
function LineHandles(props: OverlayProps<LineHandleItem>): null {
  return useSaid('lineHandles', 'LineHandles', props);
}

/** The points a line starts from or lands on. */
function ConnectPoints(props: OverlayProps<ConnectPointItem>): null {
  return useSaid('connectPoints', 'ConnectPoints', props);
}

/** The line being drawn, where it would land and what it would move. */
function ConnectPreview(props: OverlayProps<ConnectPreviewItem>): null {
  return useSaid('connectPreview', 'ConnectPreview', props);
}

/** What a drag would drop into, the gap it would go into and the bar
 *  where it stops. */
function DropMarks(props: OverlayProps<DropMarkItem>): null {
  return useSaid('dropMarks', 'DropMarks', props);
}

/** What is being placed or dragged in. */
function GhostOverlay(props: OverlayProps<GhostItem>): null {
  return useSaid('ghost', 'Ghost', props);
}

/** Each region's hairline and chip. Removed, the chip takes no press,
 *  and a region is still chosen with Escape from something in it. */
function Regions(props: OverlayProps<RegionItem>): null {
  return useSaid('regions', 'Regions', props);
}

/** The handles a diagram kind shows by its things (`Kind.handles`).
 *  Removed, none is shown, pressed or reached by key; a look of the
 *  host's own keeps the press, the keys and the name said. */
function KindHandles(props: OverlayProps<KindHandleItem>): null {
  return useSaid('kindHandles', 'KindHandles', props);
}

/** The words by the pointer. */
function Hint(props: OverlayProps<HintItem>): null {
  return useSaid('hint', 'Hint', props);
}

/** The ring of a long press. */
function HoldRing(props: OverlayProps<HoldRingItem>): null {
  return useSaid('holdRing', 'HoldRing', props);
}

/** The field over text being edited. Removed, text is not edited on the
 *  canvas. Its look is the field's own: give it a class. */
function TextField(props: OverlaySwitchProps): null {
  return useSaid('textField', 'TextField', props);
}

/** The region a screen reader hears the selection in. Removing it takes
 *  the editor's words from people who cannot see it. */
function Status(props: OverlaySwitchProps): null {
  return useSaid('status', 'Status', props);
}

/** The overlay components `Canvas` carries, by the name each is used
 *  under: `<Canvas.Selection />`. */
export interface OverlayComponents {
  Selection: (props: OverlayProps<SelectionItem>) => null;
  SelectedRow: (props: OverlayProps<SelectedRowItem>) => null;
  Marquee: (props: OverlayProps<MarqueeItem>) => null;
  Guides: (props: OverlayProps<GuideItem>) => null;
  ResizeHandles: (props: OverlayProps<ResizeHandleItem>) => null;
  RotateHandle: (props: OverlayProps<RotateHandleItem>) => null;
  LineHandles: (props: OverlayProps<LineHandleItem>) => null;
  ConnectPoints: (props: OverlayProps<ConnectPointItem>) => null;
  ConnectPreview: (props: OverlayProps<ConnectPreviewItem>) => null;
  DropMarks: (props: OverlayProps<DropMarkItem>) => null;
  Ghost: (props: OverlayProps<GhostItem>) => null;
  Regions: (props: OverlayProps<RegionItem>) => null;
  KindHandles: (props: OverlayProps<KindHandleItem>) => null;
  Hint: (props: OverlayProps<HintItem>) => null;
  HoldRing: (props: OverlayProps<HoldRingItem>) => null;
  TextField: (props: OverlaySwitchProps) => null;
  Status: (props: OverlaySwitchProps) => null;
}

export const OVERLAY_COMPONENTS: OverlayComponents = {
  Selection,
  SelectedRow,
  Marquee,
  Guides,
  ResizeHandles,
  RotateHandle: RotateOverlay,
  LineHandles,
  ConnectPoints,
  ConnectPreview,
  DropMarks,
  Ghost: GhostOverlay,
  Regions,
  KindHandles,
  Hint,
  HoldRing,
  TextField,
  Status,
};
