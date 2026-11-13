/* The whole editor as one component: `EditorRoot`, the kit's dictionary, the
   canvas and every part of the kit, laid out on a grid. Each region can
   be left out or replaced, the side panels collapse, a narrow box (by a
   container query on the editor's own box, not the window) puts them over
   the canvas, and F6 moves between the regions. Nothing here is more than
   a host could write from the same parts. */

import type { Colors } from '@drawsmith/core/svg';
import {
  ariaKeys,
  Canvas,
  type CanvasHandle,
  type CanvasProps,
  EditorRoot,
  type EditorRootProps,
  type KeyBinding,
  useEditorSession,
  useIcons,
  useKeyAction,
  useKeymap,
  useLabels,
  usePointerType,
  useThemeScope,
} from '@drawsmith/react/edit';
import {
  type CSSProperties,
  isValidElement,
  type KeyboardEvent,
  type ReactElement,
  type ReactNode,
  type Ref,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { COMMAND_PALETTE_ACTION, CommandPalette } from './command-palette';
import { ContextMenu } from './context-menu';
import { ExportButton } from './export';
import { UiIcon, type UiIconName } from './icons';
import { ImportButton } from './import';
import { Inspector } from './inspector';
import { type UiLabelsInput, UiLabelsProvider, useUiLabels } from './labels';
import { LayersPanel } from './layers-panel';
import { Minimap } from './minimap';
import { Palette } from './palette';
import { classOf, dataOf, type PartClassName } from './parts';
import { Toolbar } from './toolbar';
import { ZoomControls } from './zoom-controls';

/** The host action that moves focus to the next region, bound to F6. */
export const NEXT_REGION_ACTION = 'nextRegion';
/** The host action that moves focus to the region before, bound to
 *  Shift+F6. */
export const PREVIOUS_REGION_ACTION = 'previousRegion';

/** Below this width of its own box, in pixels, the editor puts its side
 *  panels over the canvas; `ui.css` holds the same number in its
 *  container query. */
export const EDITOR_NARROW = 720;

/** A region of the editor: absent or true for the kit's part, false to
 *  leave it out, or an element to draw in its place. */
export type EditorPart = boolean | ReactElement;

/** The state of the editor, for `className` and `data-*`. */
export interface EditorState {
  /** Its box is narrower than `EDITOR_NARROW`, so the palette and the side
   *  panel open over the canvas. */
  readonly narrow: boolean;
  /** The last press on the canvas was a finger, so targets are larger. */
  readonly touch: boolean;
}

/** Props of `Editor`. */
export interface EditorProps extends Omit<EditorRootProps, 'children'> {
  /** The colours of the whole editor: `light`, `dark`, `system` or
   *  `page`. Absent: `page`. */
  colors?: Colors;
  /** The theme the canvas measures and draws with, as `EditorRoot` takes
   *  it. Its colours are scoped to the whole editor's box, so the kit's
   *  parts take theirs from it too. Pass a stable value. */
  theme?: EditorRootProps['theme'];
  /** As `Canvas` takes it: told the view whenever it changes. */
  onViewportChange?: CanvasProps['onViewportChange'];
  /** As `Canvas` takes it: told what each copy, cut and paste did. */
  onClipboard?: CanvasProps['onClipboard'];
  /** As `Canvas` takes them: a host's own content inside nodes and on
   *  edge labels, and the size of nodes it draws itself. */
  renderNode?: CanvasProps['renderNode'];
  renderEdgeLabel?: CanvasProps['renderEdgeLabel'];
  renderEndLabel?: CanvasProps['renderEndLabel'];
  renderFrameTitle?: CanvasProps['renderFrameTitle'];
  nodeSize?: CanvasProps['nodeSize'];
  /** The kit's words: any part of its dictionary. The editor's own words
   *  are `labels`, as `EditorRoot` takes them. Pass a stable value. */
  uiLabels?: UiLabelsInput;
  className?: PartClassName<EditorState>;
  style?: CSSProperties;
  /** What `Canvas` gives through `ref`: fit, zoom, the session, focus. */
  ref?: Ref<CanvasHandle>;
  /** The toolbar along the top. */
  toolbar?: EditorPart;
  /** The shapes, on the side the page starts reading from. */
  palette?: EditorPart;
  /** The inspector, on the side the page reads towards. */
  inspector?: EditorPart;
  /** The layers, under the inspector. */
  layers?: EditorPart;
  /** The minimap, in the canvas's far corner. */
  minimap?: EditorPart;
  /** The zoom controls, under the minimap. */
  zoomControls?: EditorPart;
  /** The menu a right click, the ContextMenu key or Shift+F10 opens. */
  contextMenu?: EditorPart;
  /** The command palette (Mod+K), with its button at the toolbar's end.
   *  An element in its place gets no button. */
  commandPalette?: EditorPart;
  /** The import button, at the toolbar's end. */
  importButton?: EditorPart;
  /** The export button, at the toolbar's end. */
  exportButton?: EditorPart;
  /** A host's own parts, inside the same `EditorRoot`. */
  children?: ReactNode;
}

/** The part to draw for a region: the host's element, the kit's, or
 *  nothing. */
function partOf(given: EditorPart | undefined, made: () => ReactNode) {
  if (given === false) return null;
  if (given === undefined || given === true) return made();
  return given;
}

type Bindings = EditorRootProps['bindings'];

/** The host's keys with F6 and Shift+F6 bound to the region actions,
 *  unless the host bound those actions to keys of its own. */
function withRegionKeys(
  bindings: Bindings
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

/** The `data-theme` for the editor's root: the colours asked for, with
 *  `system` read from the reader's setting once the page is live. */
function useColorModeOf(
  colors: Colors | undefined
): 'light' | 'dark' | undefined {
  const dark = useSyncExternalStore(
    watchScheme,
    () => typeof matchMedia === 'function' && matchMedia(DARK).matches,
    () => undefined
  );
  if (colors === 'light' || colors === 'dark') return colors;
  if (colors === 'system' && dark !== undefined) return dark ? 'dark' : 'light';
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

/** The first element of `region` that takes focus from Tab. */
function firstFocusable(region: Element): HTMLElement | null {
  const own =
    region.getAttribute('data-drawsmith-region') === 'toolbar'
      ? region.querySelector<HTMLElement>('[role="toolbar"] [tabindex="0"]')
      : null;
  if (own) return own;
  for (const el of region.querySelectorAll<HTMLElement>(FOCUSABLE))
    if (el.tabIndex >= 0 && !el.closest('[hidden]')) return el;
  return null;
}

/** The regions of `root` that are shown, in order. */
function regionsOf(root: HTMLElement): HTMLElement[] {
  return [
    ...root.querySelectorAll<HTMLElement>('[data-drawsmith-region]'),
  ].filter(
    r => !r.closest('[hidden]') && r.closest('.drawsmith-ui-editor') === root
  );
}

/** What `Editor` passes on to `EditorRoot`, besides the bindings: a prop
 *  `EditorRoot` takes that is missing here fails to compile. */
const ROOT_PROPS = Object.keys({
  doc: true,
  defaultDoc: true,
  store: true,
  onChange: true,
  onOps: true,
  onSelectionChange: true,
  iconLibraries: true,
  historyLimit: true,
  idFactory: true,
  platform: true,
  labels: true,
  connectionRule: true,
  marks: true,
  theme: true,
  fontSet: true,
  icons: true,
  shapes: true,
  layouts: true,
  transformScene: true,
  nodeSize: true,
  stackLeaves: true,
  rules: true,
  commands: true,
  extensions: true,
} satisfies Record<
  Exclude<keyof EditorRootProps, 'children' | 'bindings'>,
  true
>) as (keyof EditorProps)[];

function rootPropsOf(props: EditorProps): EditorRootProps {
  const out: Record<string, unknown> = {};
  for (const key of ROOT_PROPS)
    if (props[key] !== undefined) out[key] = props[key];
  return out as EditorRootProps;
}

/** Which side panel is open over the canvas in a narrow box. */
type Over = 'start' | 'end' | null;

function EditorFrame(props: EditorProps): ReactElement {
  const words = useUiLabels();
  const labels = useLabels();
  const session = useEditorSession();
  const { keymap, platform } = useKeymap();
  const paletteShortcut = keymap.actionShortcut(COMMAND_PALETTE_ACTION);
  const paletteKeys =
    paletteShortcut && ariaKeys(paletteShortcut, { platform });
  const icons = useIcons();
  const touch = usePointerType() === 'touch';
  const colorMode = useColorModeOf(props.colors);
  const scope = useThemeScope(props.theme, props.fontSet);
  const id = useId();
  const root = useRef<HTMLDivElement>(null);
  const [narrow, setNarrow] = useState(false);
  const [collapsed, setCollapsed] = useState({ start: false, end: false });
  const [over, setOver] = useState<Over>(null);
  const [commands, setCommands] = useState(false);

  // The editor's own width, read before the first paint and whenever it
  // changes. A box with no width yet (not laid out) counts as wide.
  useLayoutEffect(() => {
    const el = root.current;
    if (!el) return;
    const measure = () => {
      const w = el.getBoundingClientRect().width;
      setNarrow(w > 0 && w < EDITOR_NARROW);
    };
    measure();
    if (typeof ResizeObserver !== 'function') return;
    const watch = new ResizeObserver(measure);
    watch.observe(el);
    return () => watch.disconnect();
  }, []);

  // Leaving the narrow layout closes what was open over the canvas.
  useEffect(() => {
    if (!narrow) setOver(null);
  }, [narrow]);

  const palette = partOf(props.palette, () => <Palette />);
  const inspector = partOf(props.inspector, () => <Inspector />);
  const layers = partOf(props.layers, () => (
    <LayersPanel {...(touch ? { rowHeight: 44 } : {})} />
  ));
  const hasSide = inspector !== null || layers !== null;
  const shown = (side: 'start' | 'end') =>
    narrow ? over === side : !collapsed[side];
  const startShown = palette !== null && shown('start');
  const endShown = hasSide && shown('end');

  // A panel opened over the canvas takes focus, so the keys reach it.
  useEffect(() => {
    if (!over) return;
    const panel = root.current?.querySelector(
      `[data-drawsmith-side="${over}"]`
    );
    const region = panel?.querySelector('[data-drawsmith-region]');
    if (region) firstFocusable(region)?.focus();
  }, [over]);

  const toggle = (side: 'start' | 'end') => {
    if (narrow) setOver(was => (was === side ? null : side));
    else setCollapsed(was => ({ ...was, [side]: !was[side] }));
  };

  const toCanvas = () => {
    setOver(null);
    session?.focus();
  };

  /** Moves focus to the next shown region, or the one before. */
  const move = (step: 1 | -1) => {
    const el = root.current;
    if (!el) return;
    const list = regionsOf(el);
    if (list.length === 0) return;
    const now = list.findIndex(r => r.contains(document.activeElement));
    const at =
      now < 0
        ? step > 0
          ? 0
          : list.length - 1
        : (now + step + list.length) % list.length;
    const region = list[at] as HTMLElement;
    if (region.getAttribute('data-drawsmith-region') === 'canvas')
      session?.focus();
    else (firstFocusable(region) ?? region).focus();
  };

  // On the canvas the keymap binds the moves, so a host can rebind them.
  useKeyAction(NEXT_REGION_ACTION, () => move(1));
  useKeyAction(PREVIOUS_REGION_ACTION, () => move(-1));

  // Elsewhere the same bindings are read from the keymap by hand.
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.defaultPrevented) return;
    const target = e.target as Element;
    // The canvas's keys are the session's; dialogs and menus keep theirs.
    if (target.closest('.drawsmith-diagram, dialog, [role="menu"]')) return;
    const bound = keymap.find(e.nativeEvent);
    const name =
      bound && 'action' in bound && bound.action.type === 'host'
        ? bound.action.name
        : undefined;
    if (name === NEXT_REGION_ACTION || name === PREVIOUS_REGION_ACTION) {
      if (typesText(target) && !/^F\d+$/.test(e.key)) return;
      e.preventDefault();
      move(name === NEXT_REGION_ACTION ? 1 : -1);
    } else if (e.key === 'Escape') {
      const region = target.closest('[data-drawsmith-region]');
      if (
        over ||
        (region && !region.matches('[data-drawsmith-region="canvas"]'))
      ) {
        e.preventDefault();
        toCanvas();
      }
    }
  };

  const state: EditorState = { narrow, touch };
  const startId = `${id}-start`;
  const endId = `${id}-end`;
  const sideButton = (
    side: 'start' | 'end',
    label: string,
    icon: UiIconName,
    controls: string,
    open: boolean
  ) => (
    <button
      type='button'
      className='drawsmith-ui-button drawsmith-ui-editor-toggle'
      aria-label={label}
      aria-expanded={open}
      aria-controls={controls}
      data-side={side}
      {...(open ? { 'data-active': '' } : {})}
      onClick={() => toggle(side)}
    >
      <UiIcon name={icon} />
    </button>
  );
  const commandPalette =
    props.commandPalette === undefined || props.commandPalette === true ? (
      <CommandPalette open={commands} onOpenChange={setCommands} />
    ) : props.commandPalette === false ? null : (
      props.commandPalette
    );

  return (
    // The editor's own keys bubble here from every region; the regions
    // themselves are the controls.
    // biome-ignore lint/a11y/noStaticElementInteractions: see above
    <div
      ref={root}
      className={classOf('drawsmith-ui-editor', props.className, state)}
      {...dataOf(state)}
      data-theme={colorMode}
      data-drawsmith-theme={scope?.key}
      style={props.style}
      onKeyDown={onKeyDown}
    >
      {scope ? <style>{scope.css}</style> : null}
      <div className='drawsmith-ui-editor-frame'>
        <section
          className='drawsmith-ui-editor-bar'
          data-drawsmith-region='toolbar'
          aria-label={words.toolbar}
        >
          {palette !== null
            ? sideButton(
                'start',
                words.palette,
                'panelStart',
                startId,
                startShown
              )
            : null}
          {partOf(props.toolbar, () => (
            <Toolbar />
          ))}
          <div className='drawsmith-ui-editor-actions'>
            {props.commandPalette === undefined ||
            props.commandPalette === true ? (
              <button
                type='button'
                className='drawsmith-ui-button drawsmith-ui-editor-commands'
                aria-haspopup='dialog'
                aria-keyshortcuts={paletteKeys}
                onClick={() => setCommands(true)}
              >
                <UiIcon name='command' />
                <span className='drawsmith-ui-editor-label'>
                  {words.commandPalette}
                </span>
              </button>
            ) : null}
            {partOf(props.importButton, () => (
              <ImportButton buttonClassName='drawsmith-ui-editor-import'>
                <UiIcon name='upload' />
                <span className='drawsmith-ui-editor-label'>
                  {words.import}
                </span>
              </ImportButton>
            ))}
            {partOf(props.exportButton, () => (
              <ExportButton buttonClassName='drawsmith-ui-editor-export'>
                <UiIcon name='download' />
                <span className='drawsmith-ui-editor-label'>
                  {words.export}
                </span>
              </ExportButton>
            ))}
            {hasSide
              ? sideButton('end', words.sidePanel, 'panelEnd', endId, endShown)
              : null}
          </div>
        </section>
        {palette !== null ? (
          <div
            id={startId}
            className='drawsmith-ui-editor-start'
            data-drawsmith-side='start'
            hidden={!startShown}
            {...(!narrow && collapsed.start ? { 'data-collapsed': '' } : {})}
            {...(narrow && startShown ? { 'data-over': '' } : {})}
          >
            <section data-drawsmith-region='palette' aria-label={words.palette}>
              {palette}
            </section>
          </div>
        ) : null}
        <section
          className='drawsmith-ui-editor-stage'
          data-drawsmith-region='canvas'
          aria-label={labels.canvas}
          onPointerDown={() => {
            if (over) setOver(null);
          }}
        >
          <Canvas
            ref={props.ref}
            {...(props.colors ? { colors: props.colors } : {})}
            {...(icons.sets.length ? { icons: icons.combined } : {})}
            {...(props.onViewportChange
              ? { onViewportChange: props.onViewportChange }
              : {})}
            {...(props.onClipboard ? { onClipboard: props.onClipboard } : {})}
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
          />
          <div className='drawsmith-ui-editor-corner'>
            {partOf(props.minimap, () => (
              <Minimap />
            ))}
            {partOf(props.zoomControls, () => (
              <ZoomControls />
            ))}
          </div>
        </section>
        {hasSide ? (
          <div
            id={endId}
            className='drawsmith-ui-editor-end'
            data-drawsmith-side='end'
            hidden={!endShown}
            {...(!narrow && collapsed.end ? { 'data-collapsed': '' } : {})}
            {...(narrow && endShown ? { 'data-over': '' } : {})}
          >
            {inspector !== null ? (
              // The kit's inspector names itself as a region; a host's own
              // part in its place is a region named for it here.
              <div
                className='drawsmith-ui-editor-inspector'
                data-drawsmith-region='inspector'
                {...(isValidElement(inspector) && inspector.type !== Inspector
                  ? { role: 'region', 'aria-label': words.inspector }
                  : {})}
              >
                {inspector}
              </div>
            ) : null}
            {layers !== null ? (
              <section
                className='drawsmith-ui-editor-layers'
                data-drawsmith-region='layers'
                aria-labelledby={`${id}-layers`}
              >
                <h2 id={`${id}-layers`} className='drawsmith-ui-editor-heading'>
                  {words.layers}
                </h2>
                {layers}
              </section>
            ) : null}
          </div>
        ) : null}
      </div>
      {partOf(props.contextMenu, () => (
        <ContextMenu />
      ))}
      {commandPalette}
      {props.children}
    </div>
  );
}

/**
 * A whole diagram editor in one element: `EditorRoot` with the document, the
 * kit's dictionary, the canvas, and the toolbar, palette, inspector,
 * layers, minimap, zoom controls, context menu, command palette, import
 * and export, laid out on a grid that fills the box the host gives it.
 * Each region takes false to leave it out or an element to use instead;
 * `children` adds the host's own parts inside the same `EditorRoot`. The side
 * panels collapse from buttons in the toolbar, and in a box narrower than
 * `EDITOR_NARROW` they open over the canvas instead and close on Escape
 * or a press on the canvas. F6 and Shift+F6 move between the regions.
 * Two editors on a page share nothing.
 */
export function Editor(props: EditorProps): ReactElement {
  const { bindings, uiLabels } = props;
  const keys = useMemo(() => withRegionKeys(bindings), [bindings]);
  return (
    <EditorRoot {...rootPropsOf(props)} bindings={keys}>
      <UiLabelsProvider {...(uiLabels ? { labels: uiLabels } : {})}>
        <EditorFrame {...props} />
      </UiLabelsProvider>
    </EditorRoot>
  );
}
