/* The context menu the canvas asks for: at the pointer for a right click
   or a long press, beside the selection (never over it) for the
   ContextMenu key or Shift+F10. Its items depend on what was asked
   about, and each command item comes from `useCommand`, so its label,
   whether it can run and its shortcut are what the toolbar and the keys
   say. */

import {
  ariaKeys,
  type ContextMenuRequest,
  formatKeys,
  type SessionActionName,
  type SessionKeyActionName,
  useAction,
  useClipboard,
  useCommand,
  useCommands,
  useContextMenu,
  useEdge,
  useEditorSession,
  useKeymap,
  useViewport,
} from '@drawsmith/react/edit';
import {
  type CSSProperties,
  type ReactElement,
  type ReactNode,
  useEffect,
} from 'react';
import { UiIcon, type UiIconName } from './icons';
import { useUiLabels } from './labels';
import { useLockWord } from './lock';
import {
  MenuEntry,
  MenuFrame,
  type MenuItemState,
  MenuSeparator,
  type MenuState,
} from './menu';
import type { PartClassName } from './parts';
import type { Box } from './position';

const COMMAND_ICONS: Readonly<Record<string, UiIconName>> = {
  deleteElements: 'delete',
  duplicate: 'duplicate',
  group: 'group',
  frameSelection: 'frame',
  bringForward: 'forward',
  sendBackward: 'backward',
  setLocked: 'lock',
  clearWaypoints: 'route',
  tidy: 'tidy',
};

/** Auto layout in each of the four directions, with the arguments it
 *  runs with (kept, so an item's enabled state is not worked out again on
 *  every render). */
const AUTO_LAYOUT: readonly (readonly [
  'autoLayoutDown' | 'autoLayoutUp' | 'autoLayoutRight' | 'autoLayoutLeft',
  { direction: string },
])[] = [
  ['autoLayoutDown', { direction: 'TB' }],
  ['autoLayoutUp', { direction: 'BT' }],
  ['autoLayoutRight', { direction: 'LR' }],
  ['autoLayoutLeft', { direction: 'RL' }],
];

/** Props of `ContextMenu.Item`. */
export interface ContextMenuItemProps {
  /** The registered name of the command it runs; its label, enabled
   *  state and shortcut come from `useCommand`. */
  command?: string;
  /** The arguments it runs with. Absent: it acts on the selection. */
  args?: unknown;
  /** The label. Absent: the command's. Needed without a command. */
  label?: string;
  icon?: ReactNode;
  /** Without a command: what choosing it does. */
  onSelect?: () => void;
  /** Without a command: whether it can be chosen. */
  disabled?: boolean;
  /** Without a command: its shortcut as a person reads it, and the
   *  `aria-keyshortcuts` value. */
  shortcutLabel?: string;
  ariaKeyShortcuts?: string;
  /** Replaces what the item shows. */
  children?: ReactNode;
  className?: PartClassName<MenuItemState>;
}

function CommandItem(
  props: ContextMenuItemProps & { command: string }
): ReactElement {
  const command = useCommand(props.command, props.args);
  const lock = useLockWord(props.command === 'setLocked');
  const name = COMMAND_ICONS[props.command];
  return (
    <MenuEntry
      label={props.label ?? lock?.label ?? command.label}
      icon={props.icon ?? lock?.icon ?? (name ? <UiIcon name={name} /> : null)}
      disabled={!command.enabled}
      shortcutLabel={command.shortcut?.label}
      ariaKeyShortcuts={command.shortcut?.aria}
      onSelect={() => command.run()}
      {...(props.children === undefined ? {} : { children: props.children })}
      {...(props.className === undefined ? {} : { className: props.className })}
    />
  );
}

/** One item: a command by name, or an action of the host's own. Choosing
 *  it closes the menu. */
function ContextMenuItem(props: ContextMenuItemProps): ReactElement {
  if (props.command !== undefined)
    return <CommandItem {...props} command={props.command} />;
  return (
    <MenuEntry
      label={props.label ?? ''}
      icon={props.icon}
      disabled={props.disabled === true}
      shortcutLabel={props.shortcutLabel}
      ariaKeyShortcuts={props.ariaKeyShortcuts}
      {...(props.onSelect ? { onSelect: props.onSelect } : {})}
      {...(props.children === undefined ? {} : { children: props.children })}
      {...(props.className === undefined ? {} : { className: props.className })}
    />
  );
}

/** Cut and copy, written through the asynchronous clipboard (the browser
 *  sends its own copy and cut events only to what has focus, and the
 *  menu has it). Paste is left out: the browser hands over the clipboard
 *  only in its own paste event, or after asking permission. */
function ClipboardItems(): ReactElement {
  const words = useUiLabels();
  const clip = useClipboard();
  const { platform } = useKeymap();
  const keys = (k: string) => ({
    shortcutLabel: formatKeys(k, { platform }),
    ariaKeyShortcuts: ariaKeys(k, { platform }),
  });
  return (
    <>
      <ContextMenuItem
        label={words.cut}
        icon={<UiIcon name='cut' />}
        disabled={!clip.canCut}
        onSelect={() => {
          void clip.cut();
        }}
        {...keys('Mod+X')}
      />
      <ContextMenuItem
        label={words.copy}
        icon={<UiIcon name='copy' />}
        disabled={!clip.canCopy}
        onSelect={() => {
          void clip.copy();
        }}
        {...keys('Mod+C')}
      />
    </>
  );
}

/** One of the session's own actions, from `useAction`. */
function ActionItem(props: {
  action: SessionActionName | SessionKeyActionName;
}): ReactElement {
  const action = useAction(props.action);
  return (
    <MenuEntry
      label={action.label}
      disabled={!action.enabled}
      shortcutLabel={action.shortcut?.label}
      ariaKeyShortcuts={action.shortcut?.aria}
      onSelect={() => action.run()}
    />
  );
}

/** "Reset route", only for one edge that has bends. */
function RouteItem(props: { id: string }): ReactElement | null {
  const edge = useEdge(props.id);
  if (!edge?.waypoints?.length) return null;
  return <ContextMenuItem command='clearWaypoints' />;
}

/** The items for a request: on elements, the commands on the selection
 *  and copying and pasting a style; on empty canvas, select all, fit, tidy
 *  up and auto layout, in the document's direction or another. */
function DefaultItems(props: { request: ContextMenuRequest }): ReactElement {
  const { request } = props;
  const words = useUiLabels();
  const view = useViewport();
  const registered = new Set(useCommands().map(c => c.name));
  const has = (name: string) => registered.has(name);
  const item = (name: string) =>
    has(name) ? <ContextMenuItem key={name} command={name} /> : null;
  if (request.selection.length === 0)
    return (
      <>
        <ActionItem action='selectAll' />
        <ContextMenuItem
          label={words.fit}
          icon={<UiIcon name='fit' />}
          onSelect={() => view.fit()}
        />
        {item('tidy')}
        {has('autoLayout') ? (
          <>
            <MenuSeparator />
            {item('autoLayout')}
            {AUTO_LAYOUT.map(([word, args]) => (
              <ContextMenuItem
                key={word}
                command='autoLayout'
                args={args}
                label={words[word]}
              />
            ))}
          </>
        ) : null}
      </>
    );
  const only = request.selection.length === 1 ? request.selection[0] : null;
  const edge =
    only !== null &&
    request.target.kind === 'element' &&
    request.target.hit.kind === 'edge';
  return (
    <>
      <ClipboardItems />
      {item('duplicate')}
      {item('deleteElements')}
      <MenuSeparator />
      <ActionItem action='copyStyle' />
      <ActionItem action='pasteStyle' />
      <MenuSeparator />
      {item('bringForward')}
      {item('sendBackward')}
      <MenuSeparator />
      {item('group')}
      {item('frameSelection')}
      {item('setLocked')}
      {edge && only !== null && has('clearWaypoints') ? (
        <RouteItem id={only} />
      ) : null}
    </>
  );
}

/** Where the menu goes: beside the selection for a key, else at the
 *  point it was asked for. */
function anchorOf(request: ContextMenuRequest): {
  anchor: Box;
  side: 'block-end' | 'inline-end';
  gap: number;
} {
  if (request.input === 'keyboard' && request.anchor)
    return { anchor: request.anchor, side: 'inline-end', gap: 8 };
  return {
    anchor: { x: request.client.x, y: request.client.y, w: 0, h: 0 },
    side: 'block-end',
    gap: 0,
  };
}

/** Props of `ContextMenu`. */
export interface ContextMenuProps {
  /** The items, or a function of the request giving them. Absent: the
   *  default items for what was asked about. */
  children?: ReactNode | ((request: ContextMenuRequest) => ReactNode);
  /** The accessible name. Absent: the kit's `menu` label for the number
   *  of elements it acts on. */
  label?: string;
  className?: PartClassName<MenuState>;
  style?: CSSProperties;
}

/**
 * Draws the context menu the canvas under the same `EditorRoot` asks for. While
 * it is in the page the browser's own menu stays shut over the canvas.
 * Focus moves into the menu when it opens and back to the canvas when it
 * closes; Escape, Tab, a press outside, a scroll, a change of view and a
 * choice close it.
 */
function ContextMenuRoot(props: ContextMenuProps): ReactElement | null {
  const { request, close } = useContextMenu();
  const words = useUiLabels();
  const view = useViewport();
  const editor = useEditorSession();

  // Panning or zooming the canvas moves what the menu is about.
  useEffect(() => {
    if (!request) return;
    const was = view.get()?.view;
    return view.subscribe(() => {
      const now = view.get()?.view;
      if (
        was &&
        now &&
        (now.x !== was.x || now.y !== was.y || now.zoom !== was.zoom)
      )
        close();
    });
  }, [request, view, close]);

  if (!request) return null;
  const { anchor, side, gap } = anchorOf(request);
  const items =
    typeof props.children === 'function'
      ? props.children(request)
      : (props.children ?? <DefaultItems request={request} />);
  return (
    <MenuFrame
      // A new request is a new menu, which takes focus again.
      key={`${request.input}:${request.client.x},${request.client.y}`}
      label={props.label ?? words.menu(request.selection.length)}
      anchor={anchor}
      side={side}
      gap={gap}
      placeKey={request}
      onClose={() => close()}
      restoreFocus={() => editor?.focus()}
      {...(props.className === undefined ? {} : { className: props.className })}
      {...(props.style === undefined ? {} : { style: props.style })}
    >
      {items}
    </MenuFrame>
  );
}

/** The context menu and its parts. */
export const ContextMenu: typeof ContextMenuRoot & {
  Item: typeof ContextMenuItem;
  Separator: typeof MenuSeparator;
} = Object.assign(ContextMenuRoot, {
  Item: ContextMenuItem,
  Separator: MenuSeparator,
});
