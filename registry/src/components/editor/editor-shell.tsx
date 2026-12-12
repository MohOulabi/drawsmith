'use client';

import type { ShapeName } from '@drawsmith/core';
import type { Op } from '@drawsmith/core/edit';
import type { DiagramFile } from '@drawsmith/core/file';
import { mindMap, sequence } from '@drawsmith/core/kinds';
import {
  ariaKeys,
  Canvas,
  type CanvasHandle,
  type CanvasProps,
  COMMAND_PALETTE_ACTION,
  type DoubleClickRequest,
  EditorRoot,
  type EditorRootProps,
  FIND_ACTION,
  formatKeys,
  type KeyBinding,
  makeRoom,
  type NodeSpec,
  OVERLAY_NAMES,
  type OverlayName,
  type OverlayOptions,
  useAbilities,
  useDiagramStore,
  useDoubleClick,
  useEditorSession,
  useKeyAction,
  useKeymap,
  useLabels,
  usePlace,
} from '@drawsmith/react/edit';
import * as React from 'react';
import { BarButton } from '@/components/editor/bar-button';
import {
  CommandPalette,
  type PaletteEntry,
} from '@/components/editor/command-palette';
import { EditorContextMenu } from '@/components/editor/context-menu';
import { EditorToolbar } from '@/components/editor/document-bar';
import {
  ExportDialog,
  type ExportDialogProps,
  type ExportSettings,
} from '@/components/editor/export-dialog';
import {
  type FindField,
  type FindHost,
  FindHostContext,
} from '@/components/editor/find';
import {
  createFloatingHost,
  FLOATING_ACTION,
  FloatingHostContext,
} from '@/components/editor/floating';
import { HoverCard } from '@/components/editor/hover-card';
import { ImportDialog } from '@/components/editor/import-dialog';
import {
  type EditorLabels,
  EditorLabelsProvider,
  useEditorLabels,
} from '@/components/editor/labels';
import { NodePicker } from '@/components/editor/node-picker';
import { PagesFrameContext } from '@/components/editor/pages';
import { SelectionBar } from '@/components/editor/selection-bar';
import {
  SHORTCUTS_ACTION,
  ShortcutsDialog,
} from '@/components/editor/shortcuts-dialog';
import {
  type EditorTemplate,
  EmptyCanvas,
  TemplateDialog,
} from '@/components/editor/template-dialog';
import { TextBar } from '@/components/editor/text-bar';
import { ToolRail } from '@/components/editor/tool-rail';
import { WritingBar } from '@/components/editor/writing-bar';
import {
  SnapSwitchContext,
  ZoomControl,
} from '@/components/editor/zoom-control';
import { PanelIcon } from '@/components/icons/panel';
import { SwatchThemeContext } from '@/components/swatch-picker';
import { DirectionProvider } from '@/components/ui/direction';
import { PortalContainer } from '@/components/ui/portal-container';
import { TooltipProvider } from '@/components/ui/tooltip';
import { LINEWEIGHT_THEME } from '@/lib/lineweight-theme';
import { cn } from '@/lib/utils';

/** The host action that moves focus to the next region, bound to F6. */
export const NEXT_REGION_ACTION = 'nextRegion';
/** The host action that moves focus to the region before, bound to
 *  Shift+F6. */
export const PREVIOUS_REGION_ACTION = 'previousRegion';

/** Below this width of its own box, in pixels, the editor opens its side
 *  columns over the canvas. The container queries in the classes below
 *  hold the same number, and each has a twin keyed on `data-narrow`, which
 *  `compact` sets at any width. */
export const EDITOR_NARROW = 720;

/** The least room the canvas keeps beside the rail and the docked side
 *  columns, in pixels. A wider box that would leave the canvas less opens
 *  its columns over the canvas too, as a narrow one does. */
export const DOCK_CANVAS = 480;

/** The widths of the rail and of the side columns, in pixels, as their
 *  classes below draw them. */
const RAIL_WIDTH = 52;
const LISTS_WIDTH = 248;
const PANELS_WIDTH = 288;

/** Whether an editor `width` pixels wide takes the narrow layout, with
 *  `docked` pixels of rail and side columns beside its canvas: below
 *  `EDITOR_NARROW`, or where docking would leave the canvas less than
 *  `DOCK_CANVAS`. A box with no width yet (not laid out) counts as wide. */
export function isNarrow(width: number, docked: number): boolean {
  return width > 0 && (width < EDITOR_NARROW || width - docked < DOCK_CANVAS);
}

/** What fills one of the shell's slots: absent for the shell's own
 *  control, false to leave the slot empty, or an element to draw in its
 *  place. */
export type SlotContent = React.ReactNode | false;

/** What `EditorShell` takes: what `EditorRoot` and `Canvas` take, passed
 *  through, the words, and the slots. */
export interface EditorShellProps extends Omit<EditorRootProps, 'children'> {
  /** The colours: `light` (Galley) or `dark` (Lampblack) set on the
   *  editor's own root, `system` following the reader's setting, or
   *  `page` (the default) taking them from the page. */
  colors?: 'light' | 'dark' | 'system' | 'page';
  /** Which way the editor reads. Its menus, arrow keys and columns follow
   *  it. Default `ltr`. */
  dir?: 'ltr' | 'rtl';
  /** The theme the canvas measures and draws with, and the colour
   *  swatches show. Default `LINEWEIGHT_THEME`. Pass a stable value. */
  theme?: EditorRootProps['theme'];
  /** The interface's own words: any part of the dictionary, over the
   *  English. The engine's words (commands, tools, shapes) are `labels`,
   *  as `EditorRoot` takes them. Pass a stable value. */
  editorLabels?: Partial<EditorLabels>;
  /** As `Canvas` takes them. */
  onViewportChange?: CanvasProps['onViewportChange'];
  onClipboard?: CanvasProps['onClipboard'];
  icons?: CanvasProps['icons'];
  renderNode?: CanvasProps['renderNode'];
  renderEdgeLabel?: CanvasProps['renderEdgeLabel'];
  renderEndLabel?: CanvasProps['renderEndLabel'];
  renderFrameTitle?: CanvasProps['renderFrameTitle'];
  nodeSize?: CanvasProps['nodeSize'];
  /** What `Canvas` gives through `ref`: fit, zoom, the session, focus. */
  ref?: React.Ref<CanvasHandle>;
  /** The narrow layout at any width: the bar's buttons show only their
   *  icons, and the lists and panels start shut and open over the canvas
   *  from their buttons. For an editor set in a column of a page, where
   *  the drawing should have the room. Absent or false, the editor takes
   *  that layout only below `EDITOR_NARROW` pixels of its own width, or
   *  where docking its columns would leave the canvas less than
   *  `DOCK_CANVAS`. */
  compact?: boolean;
  /** For an editor set in a page that scrolls: the wheel and a swipe over
   *  the canvas scroll the page until the canvas is pressed (see
   *  `Canvas`'s `pressToPan`). Read when the editor starts. */
  pressToPan?: boolean;
  /** The least size, in pixels on screen, of a node's label in the first
   *  view: a diagram that fitted whole would draw its labels smaller, as a
   *  wide flow on a phone does, opens at that size from its top and its
   *  reading start, and the person pans to the rest (see `Canvas`'s
   *  `readableFit`). Read when the editor starts. Default none. */
  readableFit?: number;
  /** An end of a line dragged onto the end of another line lands on the
   *  same point, so like lines merge (see `Canvas`'s `mergeOnDrop`). Read
   *  when the editor starts. Default true; false leaves a drop on a line's
   *  end to the node, its side or its connection point. */
  mergeOnDrop?: boolean;
  /** Which of the things the canvas draws over the diagram are on, by
   *  name, as `createEditor` takes them: each on unless false. Off, one
   *  is not drawn and takes no press, as `<Canvas.Regions show={false} />`
   *  inside the canvas does. `{ regions: false }` draws no hairline and
   *  no chip round a region; the region is still chosen with Escape from
   *  something in it, or from the element list. */
  overlays?: OverlayOptions;
  /** What goes inside the canvas: its own components that restyle,
   *  replace or remove what it draws over the diagram, such as
   *  `<Canvas.KindHandles>` given a function that draws a kind's handles
   *  the host's way. */
  canvasChildren?: React.ReactNode;
  /** The host's own header, above everything. */
  header?: React.ReactNode;
  /** The document bar along the top. */
  toolbar?: SlotContent;
  /** The tool rail and shapes, on the inline-start side. */
  toolRail?: SlotContent;
  /** What the shell's tool rail offers to add, in place of the shapes:
   *  `RailItem`s of the host's own. */
  railItems?: React.ReactNode;
  /** The column beside the rail, for lists (elements, history). Empty, it
   *  is not drawn. */
  lists?: React.ReactNode;
  /** The column on the inline-end side, for panels (the inspector).
   *  Empty, it is not drawn. */
  panels?: React.ReactNode;
  /** The canvas's far corner, for a minimap. */
  minimap?: React.ReactNode;
  /** The zoom control, in the canvas's near corner. */
  zoomControl?: SlotContent;
  /** The bar with its Stop button shown at the canvas's top while text
   *  arrives (`source` with `streaming`). */
  writingBar?: SlotContent;
  /** The menu a right click, a long press, the ContextMenu key or
   *  Shift+F10 opens. */
  contextMenu?: SlotContent;
  /** What a double click (or a double tap) on empty canvas, or on a
   *  frame's body, places there, centred, in that frame, with its text
   *  field open, as one undo step. `true` (the default): the shape last
   *  added in this editor, a rectangle at first, text placed with the text
   *  tool included. `'text'`: always a text element, as whiteboards and
   *  draw.io start text there. A function: the node it gives for the
   *  request, or nothing to place nothing this time. `false`: nothing, the
   *  double click left to the browser as with no editor listening. */
  placeOnDoubleClick?: DoubleClickPlacing;
  /** What a new line dropped on empty canvas offers to make there.
   *  Absent: a `NodePicker` of the rail's shapes. False: none, and such a
   *  drop makes nothing. */
  nodePicker?: SlotContent;
  /** The command palette, opened by Mod+K and by its button in the bar. */
  commandPalette?: SlotContent;
  /** The keyboard shortcuts dialog, opened by ? while the keys are on
   *  the canvas or the bars, and from a row of the command palette:
   *  absent for the registry's `ShortcutsDialog`, false for none (and ?
   *  then types nothing), or an element of the host's own, which opens
   *  itself on the `shortcuts` host action (`useKeyAction`). */
  shortcuts?: SlotContent;
  /** The bar of actions that floats by the selection: absent or false for
   *  none (the default, since not every editor wants one), true for the
   *  registry's `SelectionBar`, or an element of the host's own. While it
   *  is on, Alt+F10 (the `focusFloating` host action) reaches it from the
   *  canvas. */
  selectionBar?: boolean | React.ReactNode;
  /** The bar of looks that floats above an open text field, for the words
   *  selected in it: absent or false for none (the default), true for the
   *  registry's `TextBar`, or an element of the host's own. */
  textBar?: boolean | React.ReactNode;
  /** The card that floats by an element under the pointer: absent or
   *  false for none, true for the registry's `HoverCard`, or an element of
   *  the host's own. While it is on, Alt+F10 reaches it too. */
  hoverCard?: boolean | React.ReactNode;
  /** The two plus handles by a mind map topic selected alone, which add a
   *  child and the next sibling: absent or false for none, true to give
   *  the editor the library's mind map kind (`mindMap`), whose handles
   *  they are. A kind named `mindmap` in `kinds` is the host's own mind
   *  map and is left as it is. `Editor` turns them on. While they are on,
   *  Alt+F10 puts the keys on the handles of what is selected. */
  topicButtons?: boolean;
  /** The plus buttons of a sequence diagram: one by a lifeline selected
   *  alone, which adds an activation bar, and one by the first of the
   *  messages selected, which wraps them in a fragment. Absent or false
   *  for none, true to give the editor the library's sequence kind
   *  (`sequence`), whose handles they are. A kind named `sequence` in
   *  `kinds` is the host's own and is left as it is. `Editor` turns them
   *  on. While they are on, Alt+F10 puts the keys on the handles of what
   *  is selected. */
  sequenceButtons?: boolean;
  /** The diagram as text, shown in the canvas's place while the bar's
   *  switch is on. Absent, the switch is not shown. */
  textView?: React.ReactNode;
  /** Whether the text is shown, for a host that keeps it; absent, the
   *  shell keeps it. */
  showText?: boolean;
  onShowTextChange?: (shown: boolean) => void;
  /** The host's logo, then the document's name and a few words on its
   *  state, at the start of the bar. */
  logo?: React.ReactNode;
  fileName?: React.ReactNode;
  fileState?: React.ReactNode;
  /** Opens the host's own export from the bar's button, in place of the
   *  shell's export dialog. */
  openExport?: () => void;
  /** An export control in place of the bar's button; false for none. */
  exportButton?: React.ReactNode;
  /** The exporters the shell's export dialog offers: a list in place of
   *  JSON, Mermaid and SVG, or a function from those to the list. A PNG
   *  format comes this way, from the host. */
  exporters?: ExportDialogProps['exporters'];
  /** The name an export is saved under, without its extension. Default
   *  `diagram`. */
  exportFileName?: string;
  /** What the export dialog remembers (the format last chosen, the
   *  picture's choices and each format's own inputs), held by the host,
   *  with `onExportSettingsChange`. They belong to the person exporting,
   *  not to the diagram, so they are never written into the document.
   *  Absent: the shell keeps them for as long as it is mounted. */
  exportSettings?: ExportSettings;
  /** Called with the export dialog's settings each time a choice in it
   *  changes, for a host that keeps them (in its own storage, say) and
   *  passes them back as `exportSettings`. */
  onExportSettingsChange?: (settings: ExportSettings) => void;
  /** Opens the host's own import from the bar's button, in place of the
   *  shell's import dialog. */
  openImport?: () => void;
  /** An import control in place of the bar's button; false for none. */
  importButton?: React.ReactNode;
  /** The starting points the template dialog offers, opened from the
   *  bar's button, from the command palette and from an empty canvas.
   *  Absent or empty: no dialog, and none of the three. The registry's
   *  `Editor` gives its default list unless told otherwise. */
  templates?: readonly EditorTemplate[];
  /** The host's one main action, at the bar's end. */
  primaryAction?: React.ReactNode;
  /**
   * A file of pages, held by the host, in place of `doc`: the editor
   * shows a strip of page tabs under the canvas, keeps one history,
   * selection and camera per page, follows links between pages, and
   * reports every change through `onFileChange` once a step ends, for the
   * host to keep and pass back. A file equal to the one reported changes
   * nothing, and any other is read, each page whose document differs
   * loaded as a load is. Any JSON is read through `coerceFile` from
   * `@drawsmith/core/file`, so a document is a file of one page. The code
   * for pages is loaded only when a file is given.
   */
  file?: unknown;
  /** The first file, when the editor holds it (no `file`), read as
   *  `file` is. Read once. */
  defaultFile?: unknown;
  /** Called with the whole file whenever a page's document changes (once
   *  a step ends, never once per frame of a drag) and whenever a page is
   *  added, renamed, moved, duplicated or deleted. The places the canvas
   *  writes into a document opened with none are kept and told with the
   *  next change, so opening a file reports nothing. */
  onFileChange?: (file: DiagramFile) => void;
  /** A host's own controls, inside the same `EditorRoot`. */
  children?: React.ReactNode;
  className?: string;
  style?: React.CSSProperties;
}

/** Whether an optional part is turned on. */
function isOn(given: boolean | React.ReactNode): boolean {
  return given !== undefined && given !== null && given !== false;
}

/** What a double click on empty canvas places: see
 *  `EditorShellProps.placeOnDoubleClick`. */
export type DoubleClickPlacing =
  | boolean
  | 'text'
  | ((request: DoubleClickRequest) => NodeSpec | null | undefined);

/** What to draw in a slot: the host's, the shell's, or nothing. */
/** The canvas's own component for each overlay `overlays` turns off,
 *  told to show nothing. */
function OverlaysOff({
  overlays,
}: {
  overlays: OverlayOptions;
}): React.JSX.Element {
  return (
    <>
      {OVERLAY_NAMES.filter(name => overlays[name] === false).map(name => {
        const Off = Canvas[componentOf(name)];
        return <Off key={name} show={false} />;
      })}
    </>
  );
}

/** The name an overlay's component is carried under on `Canvas`. */
function componentOf(name: OverlayName): Capitalize<OverlayName> {
  return `${name.charAt(0).toUpperCase()}${name.slice(1)}` as Capitalize<OverlayName>;
}

function slotOf(given: SlotContent | undefined, made: () => React.ReactNode) {
  if (given === false || given === null) return null;
  if (given === undefined || given === true) return made();
  return given;
}

/** The host's keys with F6 and Shift+F6 bound to the region actions,
 *  with parts floating over the canvas Alt+F10 bound to reaching them,
 *  and with a shortcuts dialog ? bound to opening it, unless the host
 *  bound those actions to keys of its own. */
function withRegionKeys(
  bindings: EditorRootProps['bindings'],
  floating: boolean,
  shortcuts: boolean
): (defaults: readonly KeyBinding[]) => readonly KeyBinding[] {
  return defaults => {
    const list =
      typeof bindings === 'function'
        ? bindings(defaults)
        : (bindings ?? defaults);
    const bound = (name: string) =>
      list.some(
        b => 'action' in b && b.action.type === 'host' && b.action.name === name
      );
    const add: KeyBinding[] = [];
    if (!bound(NEXT_REGION_ACTION))
      add.push({
        keys: 'F6',
        action: { type: 'host', name: NEXT_REGION_ACTION },
      });
    if (!bound(PREVIOUS_REGION_ACTION))
      add.push({
        keys: 'Shift+F6',
        action: { type: 'host', name: PREVIOUS_REGION_ACTION },
      });
    if (floating && !bound(FLOATING_ACTION))
      add.push({
        keys: 'Alt+F10',
        action: { type: 'host', name: FLOATING_ACTION },
      });
    // ? on every keyboard that types it with Shift, read by the character
    // so it follows the layout.
    if (shortcuts && !bound(SHORTCUTS_ACTION))
      add.push({
        keys: 'Shift+?',
        action: { type: 'host', name: SHORTCUTS_ACTION },
      });
    return add.length ? [...list, ...add] : list;
  };
}

const DARK = '(prefers-color-scheme: dark)';

function watchScheme(onChange: () => void): () => void {
  if (typeof matchMedia !== 'function') return () => {};
  const query = matchMedia(DARK);
  query.addEventListener('change', onChange);
  return () => query.removeEventListener('change', onChange);
}

/** The `data-theme` for the editor's root. `system` is unknown until the
 *  page is live, so it is said as `system`, which Lineweight's stylesheet
 *  answers with the reader's setting in the same colours. */
function useThemeOf(
  colors: EditorShellProps['colors']
): 'light' | 'dark' | 'system' | undefined {
  const dark = React.useSyncExternalStore(
    watchScheme,
    () => typeof matchMedia === 'function' && matchMedia(DARK).matches,
    () => undefined
  );
  if (colors === 'light' || colors === 'dark') return colors;
  if (colors === 'system')
    return dark === undefined ? 'system' : dark ? 'dark' : 'light';
  return undefined;
}

/** Whether an element takes typed text, where only a function key may
 *  move between regions. */
function typesText(el: Element): boolean {
  return (
    el instanceof HTMLTextAreaElement ||
    el instanceof HTMLSelectElement ||
    (el instanceof HTMLInputElement &&
      !['button', 'checkbox', 'radio', 'color', 'range'].includes(el.type)) ||
    (el instanceof HTMLElement && el.isContentEditable)
  );
}

const FOCUSABLE =
  'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [href], [tabindex]';

/** Where focus goes in a region: a bar's current stop or a tree (the
 *  element list's, not the find field above it), else its first element
 *  that Tab reaches. */
function firstFocusable(region: Element): HTMLElement | null {
  const stop = region.querySelector<HTMLElement>(
    '[role="toolbar"] [tabindex="0"], [role="tree"][tabindex="0"]'
  );
  if (stop) return stop;
  for (const el of region.querySelectorAll<HTMLElement>(FOCUSABLE))
    if (el.tabIndex >= 0 && !el.closest('[hidden]')) return el;
  return null;
}

/** Which side column is open over the canvas in a narrow editor. */
type Over = 'lists' | 'panels' | null;

/** The keys the session's keymap answers wherever focus is in the shell,
 *  short of a text field, a dialog or an open menu or list: the document's
 *  history, which no panel has keys of its own for. Everything else the
 *  keymap binds acts on the canvas's selection, and a panel's own keys
 *  (Delete in the element list, Mod+A in a field) mean something there. */
const SHELL_ACTIONS: ReadonlySet<string> = new Set(['undo', 'redo']);

/** The canvas's ground: the page's, as the drawing's own. */
const CANVAS_GROUND = {
  '--drawsmith-background': 'var(--lw-ground)',
} as React.CSSProperties;

/** The shape a double click places before any other has been added. */
const FIRST_SHAPE: ShapeName = 'rect';

/** The shapes a double click never repeats: they mean something only in
 *  a kind of diagram, or with something else given. */
const NOT_REPEATED: ReadonlySet<string> = new Set([
  'icon',
  'lifeline',
  'fragment',
]);

/** The shape a double click repeats after `ops` were applied by a person,
 *  given the one it repeated before: the last node added, by any way. */
export function rememberedShape(
  previous: ShapeName,
  ops: readonly Op[]
): ShapeName {
  let shape = previous;
  for (const op of ops)
    if (op.op === 'add' && op.node) {
      const added = op.node.shape ?? FIRST_SHAPE;
      if (!NOT_REPEATED.has(added)) shape = added;
    }
  return shape;
}

/** The node a double click places, as `placing` says, given the shape
 *  last added; null to place nothing. */
export function doubleClickNode(
  placing: DoubleClickPlacing,
  request: DoubleClickRequest,
  last: ShapeName
): NodeSpec | null {
  if (placing === false) return null;
  if (typeof placing === 'function') return placing(request) ?? null;
  return { shape: placing === 'text' ? 'text' : last };
}

/**
 * Places what `placing` says where empty canvas is double clicked, with
 * its text field open. A read-only editor places nothing.
 */
function usePlaceOnDoubleClick(placing: DoubleClickPlacing): void {
  const store = useDiagramStore();
  const session = useEditorSession();
  const last = React.useRef<ShapeName>(FIRST_SHAPE);
  // The shape of each node a person adds, by any way: a palette, a key,
  // a paste, a double click.
  React.useEffect(
    () =>
      store.onOps(event => {
        if (event.source === 'user')
          last.current = rememberedShape(last.current, event.ops);
      }),
    [store]
  );
  // A host's function is read when the double click comes, so a new one
  // on each render does not listen afresh.
  const choice = React.useRef(placing);
  choice.current = placing;
  const place = React.useCallback(
    (request: DoubleClickRequest) => {
      if (store.getState().policy.readOnly) return;
      const spec = doubleClickNode(choice.current, request, last.current);
      if (spec) session?.place.add(spec, { at: request.at, field: true });
    },
    [store, session]
  );
  useDoubleClick(placing === false ? undefined : place);
}

/** The order F6 moves through the regions. */
const REGION_ORDER = ['toolbar', 'rail', 'lists', 'canvas', 'pages', 'panels'];

function Frame(props: EditorShellProps): React.JSX.Element {
  const pages = React.useContext(PagesFrameContext);
  // With pages, what keeps state about the document shown is made afresh
  // for each page, so nothing of one page shows on another.
  const pageKey = pages?.key;
  const words = useEditorLabels();
  const labels = useLabels();
  const session = useEditorSession();
  const store = useDiagramStore();
  const { keymap, platform } = useKeymap();
  const place = usePlace();
  usePlaceOnDoubleClick(props.placeOnDoubleClick ?? true);
  const id = React.useId();
  const box = React.useRef<HTMLDivElement>(null);
  const [measuredNarrow, setNarrow] = React.useState(false);
  const narrow = props.compact === true || measuredNarrow;
  const [collapsed, setCollapsed] = React.useState({
    lists: false,
    panels: false,
  });
  const [over, setOver] = React.useState<Over>(null);
  const [paletteOpen, setPaletteOpen] = React.useState(false);
  const [exportOpen, setExportOpen] = React.useState(false);
  const [importOpen, setImportOpen] = React.useState(false);
  const [templatesOpen, setTemplatesOpen] = React.useState(false);
  const [shortcutsOpen, setShortcutsOpen] = React.useState(false);
  // The shell's own shortcuts dialog, unless the host gives its own or
  // none.
  const ownShortcuts =
    props.shortcuts === undefined || props.shortcuts === true;
  const templates = props.templates?.length ? props.templates : null;
  // The shell's own dialogs, unless the host opens its own or puts its
  // own control in the bar.
  const ownExport =
    props.openExport === undefined && props.exportButton === undefined;
  const ownImport =
    props.openImport === undefined && props.importButton === undefined;
  const [ownText, setOwnText] = React.useState(false);
  const textShown = props.textView !== undefined && (props.showText ?? ownText);
  const setText = (shown: boolean) => {
    setOwnText(shown);
    props.onShowTextChange?.(shown);
  };

  // The editor's own width, read before the first paint and whenever it
  // changes, against the room its rail and side columns would take.
  const docked =
    (props.toolRail === false || props.toolRail === null ? 0 : RAIL_WIDTH) +
    (props.lists !== undefined && props.lists !== null ? LISTS_WIDTH : 0) +
    (props.panels !== undefined && props.panels !== null ? PANELS_WIDTH : 0);
  React.useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const measure = () => {
      setNarrow(isNarrow(el.getBoundingClientRect().width, docked));
    };
    measure();
    if (typeof ResizeObserver !== 'function') return;
    const watch = new ResizeObserver(measure);
    watch.observe(el);
    return () => watch.disconnect();
  }, [docked]);

  // Leaving the narrow layout closes what was open over the canvas.
  React.useEffect(() => {
    if (!narrow) setOver(null);
  }, [narrow]);

  const hasLists = props.lists !== undefined && props.lists !== null;
  const hasPanels = props.panels !== undefined && props.panels !== null;
  const shown = (side: 'lists' | 'panels') =>
    narrow ? over === side : !collapsed[side];
  const listsShown = hasLists && shown('lists');
  const panelsShown = hasPanels && shown('panels');

  // A column opened over the canvas takes focus, so the keys reach it.
  React.useEffect(() => {
    if (!over) return;
    const region = box.current?.querySelector(`[data-editor-region="${over}"]`);
    if (region instanceof HTMLElement)
      (firstFocusable(region) ?? region).focus();
  }, [over]);

  // Finding from the keyboard: Mod+F, wherever focus is in the shell,
  // opens the lists column if it is shut and moves focus to the find field
  // a list there offers; when that find ends, the column goes back as it
  // was. With no field offered the key is the browser's.
  const finders = React.useRef<FindField[]>([]);
  const reopened = React.useRef<'collapsed' | 'over' | null>(null);
  const [findAsked, setFindAsked] = React.useState(0);
  const findHost = React.useMemo<FindHost>(
    () => ({
      offer(field) {
        finders.current = [...finders.current, field];
        return () => {
          finders.current = finders.current.filter(f => f !== field);
        };
      },
      ended() {
        const how = reopened.current;
        reopened.current = null;
        if (how === 'collapsed') setCollapsed(was => ({ ...was, lists: true }));
        else if (how === 'over') setOver(was => (was === 'lists' ? null : was));
      },
    }),
    []
  );
  const startFind = (): boolean => {
    if (finders.current.length === 0) return false;
    if (hasLists && !listsShown) {
      if (narrow) {
        setOver('lists');
        reopened.current = 'over';
      } else {
        setCollapsed(was => ({ ...was, lists: false }));
        reopened.current = 'collapsed';
      }
    }
    setFindAsked(n => n + 1);
    return true;
  };
  // After the column above has taken focus, so the field has it last.
  React.useEffect(() => {
    if (findAsked > 0) finders.current[0]?.focus();
  }, [findAsked]);
  useKeyAction(FIND_ACTION, startFind);
  useKeyAction(SHORTCUTS_ACTION, () => {
    if (!ownShortcuts) return false;
    setShortcutsOpen(true);
    return true;
  });

  // A node that is its icon is added to have its icon chosen next, so the
  // panels column, where the icon picker is, opens if it is shut.
  const newest = React.useSyncExternalStore(
    store.subscribe,
    () => store.getState().history.undo[0],
    () => undefined
  );
  const lastStep = React.useRef(newest);
  React.useEffect(() => {
    if (newest === lastStep.current) return;
    lastStep.current = newest;
    if (newest?.name.command !== 'addNode' || !hasPanels || panelsShown) return;
    const { doc, selection } = store.getState();
    const added =
      selection.length === 1
        ? doc.nodes.find(n => n.id === selection[0])
        : undefined;
    if (added?.shape !== 'icon') return;
    if (narrow) setOver('panels');
    else setCollapsed(was => ({ ...was, panels: false }));
  }, [newest, store, hasPanels, panelsShown, narrow]);

  const toggle = (side: 'lists' | 'panels') => {
    if (narrow) setOver(was => (was === side ? null : side));
    else setCollapsed(was => ({ ...was, [side]: !was[side] }));
  };

  const toCanvas = () => {
    setOver(null);
    session?.focus();
  };

  /** Moves focus to the next region shown, or the one before. */
  const move = (step: 1 | -1) => {
    const el = box.current;
    if (!el) return;
    const list = REGION_ORDER.flatMap(name => {
      const region = el.querySelector<HTMLElement>(
        `[data-editor-region="${name}"]`
      );
      return region && !region.closest('[hidden]') ? [region] : [];
    });
    if (list.length === 0) return;
    const now = list.findIndex(r => r.contains(document.activeElement));
    const at =
      now < 0
        ? step > 0
          ? 0
          : list.length - 1
        : (now + step + list.length) % list.length;
    const region = list[at] as HTMLElement;
    if (region.dataset.editorRegion === 'canvas' && !textShown)
      session?.focus();
    else (firstFocusable(region) ?? region).focus();
  };

  // On the canvas the keymap binds the moves, so a host can rebind them.
  useKeyAction(NEXT_REGION_ACTION, () => move(1));
  useKeyAction(PREVIOUS_REGION_ACTION, () => move(-1));
  // What floats over the canvas is reached from it by one key, in turn,
  // and gives focus back to it.
  const sessionNow = React.useRef(session);
  sessionNow.current = session;
  const floating = React.useMemo(
    () => createFloatingHost({ focus: () => sessionNow.current?.focus() }),
    []
  );
  useKeyAction(FLOATING_ACTION, () => {
    floating.next();
    return true;
  });
  // A kind's handles are drawn on the canvas, which keeps the focus: the
  // key puts the keys on the next of them, after the bar and the card.
  const handles = props.topicButtons === true || props.sequenceButtons === true;
  React.useEffect(() => {
    if (!handles) return;
    return floating.offer({
      order: 2,
      element: () => null,
      focus: () => sessionNow.current?.perform({ type: 'nextHandle' }) ?? false,
    });
  }, [floating, handles]);

  // Elsewhere the same bindings are read from the keymap by hand.
  const onKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.defaultPrevented) return;
    const target = e.target as Element;
    // The canvas's keys are the session's; dialogs and menus keep theirs.
    if (
      target.closest(
        '.drawsmith-diagram, [role="dialog"], [role="menu"], [role="listbox"], [data-slot=popover-content]'
      )
    )
      return;
    // Undo and redo as the keymap binds them, so a host's own chords hold
    // here too; a text field keeps the browser's undo of its typing.
    const action = typesText(target) ? null : keymap(e.nativeEvent);
    if (action && SHELL_ACTIONS.has(action.type)) {
      e.preventDefault();
      if (session) session.perform(action);
      else if (action.type === 'undo') store.undo();
      else store.redo();
      return;
    }
    const bound = keymap.find(e.nativeEvent);
    const name =
      bound && 'action' in bound && bound.action.type === 'host'
        ? bound.action.name
        : undefined;
    if (name === NEXT_REGION_ACTION || name === PREVIOUS_REGION_ACTION) {
      if (typesText(target) && !/^F\d+$/.test(e.key)) return;
      e.preventDefault();
      move(name === NEXT_REGION_ACTION ? 1 : -1);
    } else if (name === FIND_ACTION) {
      // In a text field too: Mod+F types nothing.
      if (startFind()) e.preventDefault();
    } else if (name === COMMAND_PALETTE_ACTION && !typesText(target)) {
      e.preventDefault();
      setPaletteOpen(true);
    } else if (
      name === SHORTCUTS_ACTION &&
      ownShortcuts &&
      !typesText(target)
    ) {
      e.preventDefault();
      setShortcutsOpen(true);
    } else if (e.key === 'Escape' && over) {
      e.preventDefault();
      toCanvas();
    }
  };

  const paletteShortcut = keymap.actionShortcut(COMMAND_PALETTE_ACTION);
  const commandsShortcut = paletteShortcut
    ? {
        label: formatKeys(paletteShortcut, { platform }),
        aria: ariaKeys(paletteShortcut, { platform }),
      }
    : undefined;

  const shortcutsBound = keymap.actionShortcut(SHORTCUTS_ACTION);
  const shortcutsKeys = React.useMemo(
    () =>
      shortcutsBound
        ? {
            label: formatKeys(shortcutsBound, { platform }),
            aria: ariaKeys(shortcutsBound, { platform }),
          }
        : undefined,
    [shortcutsBound, platform]
  );

  const listsId = `${id}-lists`;
  const canvasId = `${id}-canvas`;
  const panelsId = `${id}-panels`;
  const sideToggle = (side: 'lists' | 'panels', place: 'beside' | 'below') => (
    <BarButton
      label={side === 'lists' ? words.showLists : words.showPanels}
      tooltip={place}
      data-toggle={side}
      data-state={
        (side === 'lists' ? listsShown : panelsShown) ? 'open' : 'closed'
      }
      aria-expanded={side === 'lists' ? listsShown : panelsShown}
      aria-controls={side === 'lists' ? listsId : panelsId}
      className={place === 'beside' ? 'h-9 w-[38px]' : undefined}
      icon={
        side === 'lists' ? (
          <PanelIcon />
        ) : (
          <span className='-scale-x-100'>
            <PanelIcon />
          </span>
        )
      }
      onClick={() => toggle(side)}
    />
  );

  const rail = slotOf(props.toolRail, () => (
    <ToolRail
      end={hasLists ? sideToggle('lists', 'beside') : undefined}
      items={props.railItems}
      {...(templates
        ? { templates, onTemplates: () => setTemplatesOpen(true) }
        : {})}
    />
  ));
  const { readOnly } = useAbilities();
  const paletteEntries = React.useCallback(
    (defaults: readonly PaletteEntry[]): readonly PaletteEntry[] => [
      ...defaults,
      ...(templates
        ? [
            {
              id: 'templates',
              label: words.templates,
              group: 'edit' as const,
              enabled: !readOnly,
              run: () => setTemplatesOpen(true),
            },
          ]
        : []),
      ...(ownShortcuts
        ? [
            {
              id: 'shortcuts',
              label: words.keyActions.shortcuts ?? words.shortcuts,
              also: [words.shortcuts],
              group: 'view' as const,
              ...(shortcutsKeys ? { shortcut: shortcutsKeys } : {}),
              run: () => setShortcutsOpen(true),
            },
          ]
        : []),
    ],
    [words, readOnly, templates, ownShortcuts, shortcutsKeys]
  );
  const palette = slotOf(props.commandPalette, () => (
    <CommandPalette
      open={paletteOpen}
      onOpenChange={setPaletteOpen}
      {...(templates || ownShortcuts ? { entries: paletteEntries } : {})}
    />
  ));
  const toolbar = slotOf(props.toolbar, () => (
    <EditorToolbar
      start={
        hasLists && rail === null ? sideToggle('lists', 'below') : undefined
      }
      logo={props.logo}
      fileName={props.fileName}
      fileState={props.fileState}
      {...(props.textView !== undefined
        ? {
            textView: { pressed: textShown, onPressedChange: setText },
          }
        : {})}
      {...(props.commandPalette === undefined || props.commandPalette === true
        ? { onCommands: () => setPaletteOpen(true), commandsShortcut }
        : {})}
      onExport={ownExport ? () => setExportOpen(true) : props.openExport}
      exportButton={props.exportButton === false ? null : props.exportButton}
      {...(templates ? { onTemplates: () => setTemplatesOpen(true) } : {})}
      onImport={ownImport ? () => setImportOpen(true) : props.openImport}
      importButton={props.importButton === false ? null : props.importButton}
      primaryAction={props.primaryAction}
      end={hasPanels ? sideToggle('panels', 'below') : undefined}
    />
  ));
  const zoom = slotOf(props.zoomControl, () => <ZoomControl />);
  const writing = slotOf(props.writingBar, () => <WritingBar />);

  const optional = (
    given: boolean | React.ReactNode,
    made: () => React.ReactNode
  ) => (!isOn(given) ? null : given === true ? made() : given);
  return (
    <FloatingHostContext.Provider value={floating}>
      <FindHostContext.Provider value={findHost}>
        {/* Every region's keys bubble here; the regions themselves are the
          controls. */}
        {/* biome-ignore lint/a11y/noStaticElementInteractions: see above */}
        <div
          ref={box}
          data-slot='editor-frame'
          data-narrow={narrow || undefined}
          className='group/editor @container/editor flex size-full min-h-0 flex-col'
          onKeyDown={onKeyDown}
          onKeyDownCapture={e => {
            // Escape lets go of an armed shape wherever focus is, even when a
            // tooltip that was open took the key first.
            if (e.key === 'Escape' && place.placing) place.cancel();
          }}
        >
          {props.header}
          {toolbar !== null ? (
            <div
              data-slot='editor-region'
              data-editor-region='toolbar'
              className='shrink-0'
            >
              {toolbar}
            </div>
          ) : null}
          <div
            className={cn(
              'relative grid min-h-0 flex-1 [grid-template-areas:"rail_lists_canvas_panels"]',
              'grid-cols-[auto_auto_minmax(0,1fr)_auto] @max-[720px]/editor:grid-cols-[auto_0_minmax(0,1fr)_0] group-data-[narrow]/editor:grid-cols-[auto_0_minmax(0,1fr)_0]'
            )}
          >
            {rail !== null ? (
              <div
                data-slot='editor-region'
                data-editor-region='rail'
                className='flex min-h-0 [grid-area:rail]'
              >
                {rail}
              </div>
            ) : null}
            {hasLists ? (
              <section
                id={listsId}
                data-slot='editor-region'
                data-editor-region='lists'
                data-state={listsShown ? 'open' : 'closed'}
                aria-label={words.lists}
                tabIndex={-1}
                hidden={!listsShown}
                data-over={(narrow && listsShown) || undefined}
                className={cn(
                  'flex min-h-0 w-[248px] flex-col overflow-hidden border-e border-rule bg-ground-raised [grid-area:lists]',
                  '@max-[720px]/editor:absolute group-data-[narrow]/editor:absolute @max-[720px]/editor:[grid-area:auto] group-data-[narrow]/editor:[grid-area:auto] @max-[720px]/editor:inset-y-0 group-data-[narrow]/editor:inset-y-0 @max-[720px]/editor:start-[52px] group-data-[narrow]/editor:start-[52px] @max-[720px]/editor:z-20 group-data-[narrow]/editor:z-20 @max-[720px]/editor:max-w-[calc(100%-68px)] group-data-[narrow]/editor:max-w-[calc(100%-68px)]',
                  rail === null &&
                    '@max-[720px]/editor:start-0 group-data-[narrow]/editor:start-0'
                )}
              >
                <React.Fragment key={pageKey}>{props.lists}</React.Fragment>
              </section>
            ) : null}
            {/* With pages, a click or Enter on a node of a read-only editor
                follows its page link, the canvas being the control. */}
            <div
              id={canvasId}
              data-slot='editor-region'
              data-editor-region='canvas'
              className='relative min-h-0 min-w-0 overflow-hidden bg-ground [grid-area:canvas]'
              onPointerDown={() => {
                if (over) setOver(null);
              }}
              {...(pages
                ? { onClick: pages.onCanvasClick, onKeyDown: pages.onCanvasKey }
                : {})}
            >
              <Canvas
                key={`canvas:${pageKey}`}
                ref={props.ref}
                // The canvas sits on the page's ground, as paper on a desk; the
                // diagram's own surfaces stay raised. The drawing's ground is
                // set to it, not painted over it, so what the engine draws in
                // the ground's colour (the backing of a line's label, of a frame
                // title) matches what is around it, with the grid on or off.
                className='size-full'
                style={CANVAS_GROUND}
                {...(props.icons ? { icons: props.icons } : {})}
                {...(props.pressToPan ? { pressToPan: true } : {})}
                {...(props.readableFit !== undefined
                  ? { readableFit: props.readableFit }
                  : {})}
                mergeOnDrop={props.mergeOnDrop !== false}
                {...(props.onViewportChange
                  ? { onViewportChange: props.onViewportChange }
                  : {})}
                {...(props.onClipboard
                  ? { onClipboard: props.onClipboard }
                  : {})}
                {...(props.renderNode ? { renderNode: props.renderNode } : {})}
                {...(props.renderEdgeLabel
                  ? { renderEdgeLabel: props.renderEdgeLabel }
                  : {})}
                {...(props.renderEndLabel
                  ? { renderEndLabel: props.renderEndLabel }
                  : {})}
                {...(props.renderFrameTitle
                  ? { renderFrameTitle: props.renderFrameTitle }
                  : {})}
                {...(props.nodeSize ? { nodeSize: props.nodeSize } : {})}
              >
                {props.overlays ? (
                  <OverlaysOff overlays={props.overlays} />
                ) : null}
                {props.canvasChildren}
              </Canvas>
              {templates && !textShown ? (
                <EmptyCanvas
                  key={`empty:${pageKey}`}
                  onTemplates={() => setTemplatesOpen(true)}
                />
              ) : null}
              {writing !== null ? (
                <div
                  data-slot='editor-corner'
                  data-corner='writing'
                  className='pointer-events-none absolute inset-x-0 top-4 z-10 flex justify-center [&>*]:pointer-events-auto'
                >
                  <React.Fragment key={pageKey}>{writing}</React.Fragment>
                </div>
              ) : null}
              {zoom !== null ? (
                <div
                  data-slot='editor-corner'
                  data-corner='zoom'
                  className='absolute start-4 bottom-4 z-10'
                >
                  <React.Fragment key={pageKey}>{zoom}</React.Fragment>
                </div>
              ) : null}
              {props.minimap ? (
                <div
                  data-slot='editor-corner'
                  data-corner='minimap'
                  className='absolute end-4 bottom-4 z-10'
                >
                  <React.Fragment key={pageKey}>{props.minimap}</React.Fragment>
                </div>
              ) : null}
              {textShown ? (
                <section
                  data-slot='editor-text-view'
                  aria-label={labels.canvas}
                  className='absolute inset-0 z-10 flex flex-col bg-ground-raised'
                >
                  {props.textView}
                </section>
              ) : null}
            </div>
            {hasPanels ? (
              <section
                id={panelsId}
                data-slot='editor-region'
                data-editor-region='panels'
                data-state={panelsShown ? 'open' : 'closed'}
                aria-label={words.panels}
                tabIndex={-1}
                hidden={!panelsShown}
                data-over={(narrow && panelsShown) || undefined}
                className={cn(
                  'flex min-h-0 w-[288px] flex-col overflow-y-auto border-s border-rule bg-ground-raised [grid-area:panels]',
                  '@max-[720px]/editor:absolute group-data-[narrow]/editor:absolute @max-[720px]/editor:[grid-area:auto] group-data-[narrow]/editor:[grid-area:auto] @max-[720px]/editor:inset-y-0 group-data-[narrow]/editor:inset-y-0 @max-[720px]/editor:end-0 group-data-[narrow]/editor:end-0 @max-[720px]/editor:z-20 group-data-[narrow]/editor:z-20 @max-[720px]/editor:max-w-[calc(100%-68px)] group-data-[narrow]/editor:max-w-[calc(100%-68px)]'
                )}
              >
                <React.Fragment key={pageKey}>{props.panels}</React.Fragment>
              </section>
            ) : null}
          </div>
          {pages ? (
            <div
              data-slot='editor-region'
              data-editor-region='pages'
              className='min-w-0 shrink-0'
            >
              {pages.strip(canvasId)}
            </div>
          ) : null}
          <React.Fragment key={pageKey}>
            {slotOf(props.contextMenu, () => (
              <EditorContextMenu />
            ))}
            {slotOf(props.nodePicker, () => (
              <NodePicker />
            ))}
            {optional(props.selectionBar, () => (
              <SelectionBar />
            ))}
            {optional(props.textBar, () => (
              <TextBar />
            ))}
            {optional(props.hoverCard, () => (
              <HoverCard />
            ))}
            {pages?.inside}
          </React.Fragment>
          {palette}
          {ownExport ? (
            <ExportDialog
              open={exportOpen}
              onOpenChange={setExportOpen}
              {...(props.exporters ? { exporters: props.exporters } : {})}
              {...(props.exportFileName
                ? { fileName: props.exportFileName }
                : {})}
              {...(props.exportSettings
                ? { settings: props.exportSettings }
                : {})}
              {...(props.onExportSettingsChange
                ? { onSettingsChange: props.onExportSettingsChange }
                : {})}
            />
          ) : null}
          {ownImport ? (
            <ImportDialog open={importOpen} onOpenChange={setImportOpen} />
          ) : null}
          {ownShortcuts ? (
            <ShortcutsDialog
              open={shortcutsOpen}
              onOpenChange={setShortcutsOpen}
            />
          ) : (
            slotOf(props.shortcuts, () => null)
          )}
          {templates ? (
            <TemplateDialog
              open={templatesOpen}
              onOpenChange={setTemplatesOpen}
              templates={templates}
            />
          ) : null}
          {props.children}
        </div>
      </FindHostContext.Provider>
    </FloatingHostContext.Provider>
  );
}

/** What the shell passes on to `EditorRoot`, besides the theme and the
 *  bindings: a prop `EditorRoot` takes that is missing here fails to
 *  compile. */
const ROOT_PROPS = Object.keys({
  doc: true,
  defaultDoc: true,
  store: true,
  onChange: true,
  onOps: true,
  onSelectionChange: true,
  onExported: true,
  historyLimit: true,
  idFactory: true,
  platform: true,
  labels: true,
  abilities: true,
  readOnly: true,
  canConnect: true,
  onImport: true,
  onExport: true,
  onMove: true,
  onResize: true,
  canChange: true,
  source: true,
  streaming: true,
  read: true,
  settle: true,
  extend: true,
  onStreamingEnd: true,
  onStopStreaming: true,
  marks: true,
  fontSet: true,
  icons: true,
  shapes: true,
  layouts: true,
  kinds: true,
  defaultLayout: true,
  transformScene: true,
  nodeSize: true,
  stackLeavesOver: true,
  rules: true,
  commands: true,
  extensions: true,
  snapping: true,
  feel: true,
  clipboard: true,
} satisfies Record<
  Exclude<keyof EditorRootProps, 'children' | 'bindings' | 'theme'>,
  true
>) as (keyof EditorShellProps)[];

/** What the shell's editor runs with when the host gives no
 *  `extensions`: room made round a shape, a stack or a region that grew,
 *  so it never covers its neighbours. A host's own list replaces it. */
const DEFAULT_EXTENSIONS = [makeRoom];

function rootPropsOf(props: EditorShellProps): EditorRootProps {
  const out: Record<string, unknown> = {};
  for (const key of ROOT_PROPS)
    if (props[key] !== undefined) out[key] = props[key];
  return out as EditorRootProps;
}

/**
 * The whole editor in the host's box, as Lineweight draws it: a slot for
 * the host's own header; the document bar (name and state, undo and redo,
 * arrange, the text switch, the command palette's button, a new diagram
 * from a template when `templates` are given, import, export and the
 * host's main action), whose import and export open the shell's own
 * dialogs unless the host gives its own; an empty canvas offers the
 * templates too; the tool rail with the
 * shapes on the inline-start side; the canvas, with the zoom control and a
 * minimap slot in its corners; a column beside the rail for lists and one
 * on the inline-end side for panels. It wraps `EditorRoot` and `Canvas` and passes through
 * what they take, draws in `LINEWEIGHT_THEME` unless given another, and
 * keeps the editor's direction and theme for everything that floats out
 * of it. Every region can be replaced or left out, and it works with no
 * slot filled. The side columns collapse from their toggles, and below
 * `EDITOR_NARROW` of its own width they open over the canvas and close on
 * Escape or a press on the canvas. F6 and Shift+F6 move between regions.
 * The `find` host action (Mod+F in the default keys) moves focus, from
 * anywhere in the shell short of a dialog or an open menu, to the find
 * field a list in it offers (`FindHostContext`), opening the lists
 * column while the find lasts; with no field, or the binding removed,
 * the key is the browser's.
 */
export function EditorShell(props: EditorShellProps): React.JSX.Element {
  if (props.file !== undefined || props.defaultFile !== undefined)
    return (
      <React.Suspense fallback={<ShellLoading {...props} />}>
        <FilePages props={props} Shell={ShellBody} />
      </React.Suspense>
    );
  return <ShellBody {...props} />;
}

/** The part a shell given a file loads, with the strip, when one is
 *  given: a shell given a document never loads it. */
const FilePages = React.lazy(() => import('@/components/editor/file-pages'));

/** The editor's box while the part for pages loads: empty, in the
 *  editor's ground, so the page does not jump when it comes. */
function ShellLoading({
  className,
  style,
  dir = 'ltr',
}: EditorShellProps): React.JSX.Element {
  return (
    <div
      data-slot='editor'
      data-loading=''
      dir={dir}
      className={cn('lineweight relative h-full min-h-0 bg-ground', className)}
      style={style}
    />
  );
}

/** The shell around one store: `EditorShell` for a document, and for
 *  each page of a file the store of the page shown. */
function ShellBody(props: EditorShellProps): React.JSX.Element {
  const {
    bindings,
    editorLabels,
    colors,
    dir = 'ltr',
    theme = LINEWEIGHT_THEME,
    className,
    style,
  } = props;
  const floating =
    isOn(props.selectionBar) ||
    isOn(props.hoverCard) ||
    isOn(props.topicButtons) ||
    isOn(props.sequenceButtons);
  const shortcuts = props.shortcuts !== false && props.shortcuts !== null;
  const keys = React.useMemo(
    () => withRegionKeys(bindings, floating, shortcuts),
    [bindings, floating, shortcuts]
  );
  const mode = useThemeOf(colors);
  // The plus handles are the library's mind map and sequence kinds':
  // each given with the host's kinds unless one of them has its name.
  const given = props.kinds;
  const topics = props.topicButtons === true;
  const messages = props.sequenceButtons === true;
  const kinds = React.useMemo(() => {
    const own = [...(topics ? [mindMap] : []), ...(messages ? [sequence] : [])];
    const added = own.filter(o => !given?.some(k => k.name === o.name));
    return added.length > 0 ? [...(given ?? []), ...added] : given;
  }, [given, topics, messages]);
  const [portal, setPortal] = React.useState<HTMLDivElement | null>(null);
  // The "Snap" switch: off, every drag lands exactly where it is let go.
  const [snapOn, setSnapOn] = React.useState(true);
  const snap = React.useMemo(() => ({ on: snapOn, set: setSnapOn }), [snapOn]);
  return (
    <div
      data-slot='editor'
      dir={dir}
      data-theme={mode}
      className={cn(
        'lineweight relative flex h-full min-h-0 flex-col overflow-hidden bg-ground font-text text-ui text-ink',
        className
      )}
      style={style}
    >
      <EditorRoot
        {...rootPropsOf(props)}
        {...(kinds ? { kinds } : {})}
        extensions={props.extensions ?? DEFAULT_EXTENSIONS}
        snapping={snapOn ? props.snapping : false}
        theme={theme}
        bindings={keys}
      >
        <SnapSwitchContext.Provider value={snap}>
          <SwatchThemeContext.Provider value={theme}>
            <EditorLabelsProvider labels={editorLabels}>
              <DirectionProvider dir={dir}>
                <PortalContainer container={portal}>
                  <TooltipProvider>
                    <Frame {...props} />
                  </TooltipProvider>
                </PortalContainer>
              </DirectionProvider>
            </EditorLabelsProvider>
          </SwatchThemeContext.Provider>
        </SnapSwitchContext.Provider>
      </EditorRoot>
      {/* What floats out of the editor (menus, tooltips, the palette) is
          put here: inside its root, so it keeps the editor's theme and
          direction, and outside the box measured as a container, which
          would hold fixed elements to itself. */}
      <div ref={setPortal} data-slot='editor-portal' />
    </div>
  );
}
