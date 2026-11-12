/* The toolbar: the tools, undo and redo, and commands on the selection,
   as one tab stop with the arrow keys moving between its buttons. Every
   button reads its label, enabled state and shortcut from the same hooks
   a host would use, so it says what the menus and keys say. */

import {
  useAction,
  useBusy,
  useCommand,
  useCommands,
  useTool,
} from '@drawsmith/react/edit';
import {
  type CSSProperties,
  type MouseEvent,
  type ReactElement,
  type ReactNode,
  useRef,
} from 'react';
import { Icon, type IconName } from './icons';
import { useUiLabels } from './labels';
import { useLockWord } from './lock';
import { classOf, dataOf, type PartClassName } from './parts';
import { useRoving } from './roving';
import { useTooltip } from './tooltip';

/** The state of a toolbar button, for `className` and `data-*`. */
export interface ToolbarItemState {
  readonly disabled: boolean;
  /** For a tool, or a button that toggles: whether it is on. */
  readonly active: boolean;
  /** What it started is still under way, as a tidy being laid out. */
  readonly busy: boolean;
}

/** A shortcut as a control shows it. */
export interface ShownShortcut {
  /** `⌘Z` on Apple platforms, `Ctrl+Z` elsewhere. */
  readonly label: string;
  /** The `aria-keyshortcuts` value. */
  readonly aria: string;
}

/** Props of `Toolbar.Item`, a button of the host's own in the toolbar. */
export interface ToolbarItemProps {
  /** The accessible name, also shown in the tooltip. */
  label: string;
  /** The picture. Absent: the label as text. */
  icon?: ReactNode;
  /** Replaces what the button shows (the icon, or the label). */
  children?: ReactNode;
  onClick?: (event: MouseEvent<HTMLButtonElement>) => void;
  disabled?: boolean;
  /** Present for a button that toggles: whether it is on. */
  pressed?: boolean;
  /** What it started is still under way: `aria-busy` and `data-busy`. */
  busy?: boolean;
  /** The shortcut shown in the tooltip and given as
   *  `aria-keyshortcuts`. */
  shortcut?: ShownShortcut;
  className?: PartClassName<ToolbarItemState>;
  style?: CSSProperties;
}

/** A button in the toolbar: one of its arrow-key stops, with a tooltip.
 *  A disabled button stays focusable, so it can be found, and does
 *  nothing. */
function ToolbarItem(props: ToolbarItemProps): ReactElement {
  const ref = useRef<HTMLButtonElement>(null);
  const disabled = props.disabled === true;
  const state: ToolbarItemState = {
    disabled,
    active: props.pressed === true,
    busy: props.busy === true,
  };
  const tooltip = useTooltip(ref, props.label, props.shortcut?.label);
  const content = props.children ?? props.icon ?? props.label;
  const iconOnly = props.children === undefined && props.icon !== undefined;
  return (
    <>
      <button
        ref={ref}
        type='button'
        className={classOf('ds-ui-button', props.className, state)}
        style={props.style}
        data-ds-ui-item=''
        {...dataOf(state)}
        tabIndex={-1}
        aria-label={iconOnly ? props.label : undefined}
        aria-disabled={disabled || undefined}
        aria-pressed={props.pressed}
        aria-busy={state.busy || undefined}
        aria-keyshortcuts={props.shortcut?.aria}
        {...tooltip.trigger}
        onClick={e => {
          if (!disabled) props.onClick?.(e);
        }}
      >
        {content}
      </button>
      {tooltip.node}
    </>
  );
}

/** The icon each built-in command is drawn with. */
const COMMAND_ICONS: Readonly<Record<string, IconName>> = {
  deleteElements: 'delete',
  duplicate: 'duplicate',
  group: 'group',
  frameSelection: 'frame',
  bringForward: 'forward',
  sendBackward: 'backward',
  setLocked: 'lock',
  clearWaypoints: 'route',
};

/** Props of `Toolbar.Button`. */
export interface ToolbarButtonProps {
  /** The registered name of the command it runs. */
  command: string;
  /** The arguments it runs with. Absent: it acts on the selection. */
  args?: unknown;
  /** The accessible name. Absent: the command's label. */
  label?: string;
  /** The picture. Absent: the built-in icon for the command, else its
   *  label as text. */
  icon?: ReactNode;
  /** Replaces what the button shows. */
  children?: ReactNode;
  className?: PartClassName<ToolbarItemState>;
  style?: CSSProperties;
}

function iconFor(command: string): ReactNode {
  const name = COMMAND_ICONS[command];
  return name ? <Icon name={name} /> : undefined;
}

/** A button bound to a command by name: its label, whether it can run
 *  now, and its shortcut come from `useCommand`. */
function ToolbarButton(props: ToolbarButtonProps): ReactElement {
  const command = useCommand(props.command, props.args);
  const lock = useLockWord(props.command === 'setLocked');
  const shortcut =
    command.shortcutLabel && command.ariaKeyShortcuts
      ? { label: command.shortcutLabel, aria: command.ariaKeyShortcuts }
      : undefined;
  const icon = props.icon ?? iconFor(props.command);
  return (
    <ToolbarItem
      label={props.label ?? lock?.label ?? command.label}
      icon={lock?.icon ?? icon}
      disabled={!command.enabled}
      onClick={() => command.run()}
      {...(shortcut ? { shortcut } : {})}
      {...(props.children === undefined ? {} : { children: props.children })}
      {...(props.className === undefined ? {} : { className: props.className })}
      {...(props.style === undefined ? {} : { style: props.style })}
    />
  );
}

/** Props of `Toolbar.Tool`. */
export interface ToolbarToolProps {
  /** `select`, `connect` or `connect-many`. */
  name: string;
  /** The picture. Absent: the built-in one for `select` and the connect
   *  tools, else the tool's name as text. */
  icon?: ReactNode;
  children?: ReactNode;
  className?: PartClassName<ToolbarItemState>;
}

/** A tool: pressed while it is the tool in force. Pressing a connect tool
 *  that is on gives the pointer back to select. */
function ToolbarTool(props: ToolbarToolProps): ReactElement {
  const { tool, setTool, tools } = useTool();
  const info = tools.find(t => t.name === props.name);
  const on = tool === props.name;
  const icon =
    props.icon ??
    (props.name === 'select' ? (
      <Icon name='select' />
    ) : props.name.startsWith('connect') ? (
      <Icon name='connect' />
    ) : undefined);
  return (
    <ToolbarItem
      label={info?.label ?? props.name}
      icon={icon}
      pressed={on}
      onClick={() =>
        setTool(on && props.name !== 'select' ? 'select' : props.name)
      }
      {...(props.children === undefined ? {} : { children: props.children })}
      {...(props.className === undefined ? {} : { className: props.className })}
    />
  );
}

/** Props of `Toolbar.Undo` and `Toolbar.Redo`. */
export interface ToolbarHistoryProps {
  icon?: ReactNode;
  children?: ReactNode;
  className?: PartClassName<ToolbarItemState>;
}

/** Undo or redo, from `useAction`: its label, state and shortcut. */
function HistoryItem(
  props: ToolbarHistoryProps & { which: 'undo' | 'redo' }
): ReactElement {
  const { which } = props;
  const action = useAction(which);
  const shortcut =
    action.shortcutLabel && action.ariaKeyShortcuts
      ? { label: action.shortcutLabel, aria: action.ariaKeyShortcuts }
      : undefined;
  return (
    <ToolbarItem
      label={action.label}
      icon={props.icon ?? <Icon name={which} />}
      disabled={!action.enabled}
      onClick={() => action.run()}
      {...(shortcut ? { shortcut } : {})}
      {...(props.children === undefined ? {} : { children: props.children })}
      {...(props.className === undefined ? {} : { className: props.className })}
    />
  );
}

/** Undo, enabled while there is a step to undo. */
function ToolbarUndo(props: ToolbarHistoryProps): ReactElement {
  return <HistoryItem {...props} which='undo' />;
}

/** Redo, enabled while there is a step to redo. */
function ToolbarRedo(props: ToolbarHistoryProps): ReactElement {
  return <HistoryItem {...props} which='redo' />;
}

/** Props of `Toolbar.Tidy`. */
export interface ToolbarTidyProps {
  /** The picture. Absent: the built-in one. */
  icon?: ReactNode;
  children?: ReactNode;
  className?: PartClassName<ToolbarItemState>;
}

/** Tidy up: lays out the selection when it holds two or more nodes free
 *  to move, else the whole diagram. While the layout runs it is busy and
 *  does nothing. */
function ToolbarTidy(props: ToolbarTidyProps): ReactElement {
  const whole = useCommand('tidy');
  const part = useCommand('tidySelection');
  const busy = useBusy();
  const command = part.enabled ? part : whole;
  const shortcut =
    command.shortcutLabel && command.ariaKeyShortcuts
      ? { label: command.shortcutLabel, aria: command.ariaKeyShortcuts }
      : undefined;
  return (
    <ToolbarItem
      label={command.label}
      icon={props.icon ?? <Icon name='tidy' />}
      disabled={busy || !command.enabled}
      busy={busy}
      onClick={() => command.run()}
      {...(shortcut ? { shortcut } : {})}
      {...(props.children === undefined ? {} : { children: props.children })}
      {...(props.className === undefined ? {} : { className: props.className })}
    />
  );
}

/** Props of `Toolbar.Group`. */
export interface ToolbarGroupProps {
  /** The group's accessible name. */
  label?: string;
  children?: ReactNode;
  className?: string;
}

/** Buttons that belong together, named for assistive technology. */
function ToolbarGroup(props: ToolbarGroupProps): ReactElement {
  return (
    // biome-ignore lint/a11y/useSemanticElements: a fieldset is for form controls; this groups buttons in a toolbar
    <div
      role='group'
      aria-label={props.label}
      className={classOf('ds-ui-group', props.className, {})}
    >
      {props.children}
    </div>
  );
}

/** Props of `Toolbar.Separator`. */
export interface ToolbarSeparatorProps {
  className?: string;
}

/** A line between groups. */
function ToolbarSeparator(props: ToolbarSeparatorProps): ReactElement {
  return (
    <hr
      aria-orientation='vertical'
      className={classOf('ds-ui-separator', props.className, {})}
    />
  );
}

/** The commands of the default toolbar, in order, where registered. */
const ARRANGE: readonly string[] = [
  'deleteElements',
  'duplicate',
  'group',
  'frameSelection',
  'bringForward',
  'sendBackward',
  'setLocked',
];

/** The default toolbar: the select and connect tools, undo and redo,
 *  commands on the selection, and tidy up. */
function DefaultItems(): ReactElement {
  const words = useUiLabels();
  const registered = new Set(useCommands().map(c => c.name));
  return (
    <>
      <ToolbarGroup label={words.groupTools}>
        <ToolbarTool name='select' />
        <ToolbarTool name='connect' />
      </ToolbarGroup>
      <ToolbarSeparator />
      <ToolbarGroup label={words.groupHistory}>
        <ToolbarUndo />
        <ToolbarRedo />
      </ToolbarGroup>
      <ToolbarSeparator />
      <ToolbarGroup label={words.groupArrange}>
        {ARRANGE.filter(name => registered.has(name)).map(name => (
          <ToolbarButton key={name} command={name} />
        ))}
        {registered.has('tidy') && registered.has('tidySelection') ? (
          <ToolbarTidy />
        ) : null}
      </ToolbarGroup>
    </>
  );
}

/** The state of the toolbar, for `className`. */
export interface ToolbarState {
  readonly orientation: 'horizontal' | 'vertical';
}

/** Props of `Toolbar`. */
export interface ToolbarProps {
  /** The buttons. Absent: the default set. */
  children?: ReactNode;
  /** The accessible name. Absent: the kit's `toolbar` label. */
  label?: string;
  /** Which arrow keys move between buttons. Default `horizontal`. */
  orientation?: 'horizontal' | 'vertical';
  className?: PartClassName<ToolbarState>;
  style?: CSSProperties;
}

/**
 * A toolbar for the canvas under the same `Root`. With no children it
 * shows the default set; with children, those, built from `Toolbar.Button`
 * (a command by name), `Toolbar.Tool`, `Toolbar.Undo`, `Toolbar.Redo`,
 * `Toolbar.Tidy`,
 * `Toolbar.Item` (a button of the host's own), `Toolbar.Group` and
 * `Toolbar.Separator`, among any elements of the host's. It is one tab
 * stop: the arrow keys, Home and End move between the buttons.
 */
function ToolbarRoot(props: ToolbarProps): ReactElement {
  const words = useUiLabels();
  const root = useRef<HTMLDivElement>(null);
  const orientation = props.orientation ?? 'horizontal';
  const onKeyDown = useRoving(root, orientation);
  return (
    <div
      ref={root}
      role='toolbar'
      aria-label={props.label ?? words.toolbar}
      aria-orientation={orientation}
      className={classOf('ds-ui-toolbar', props.className, { orientation })}
      data-orientation={orientation}
      style={props.style}
      onKeyDown={onKeyDown}
    >
      {props.children ?? <DefaultItems />}
    </div>
  );
}

/** The toolbar and its parts. */
export const Toolbar: typeof ToolbarRoot & {
  Button: typeof ToolbarButton;
  Tool: typeof ToolbarTool;
  Undo: typeof ToolbarUndo;
  Redo: typeof ToolbarRedo;
  Tidy: typeof ToolbarTidy;
  Item: typeof ToolbarItem;
  Group: typeof ToolbarGroup;
  Separator: typeof ToolbarSeparator;
} = Object.assign(ToolbarRoot, {
  Button: ToolbarButton,
  Tool: ToolbarTool,
  Undo: ToolbarUndo,
  Redo: ToolbarRedo,
  Tidy: ToolbarTidy,
  Item: ToolbarItem,
  Group: ToolbarGroup,
  Separator: ToolbarSeparator,
});
