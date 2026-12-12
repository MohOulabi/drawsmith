'use client';

import type { DiagramDoc, PaletteKey } from '@drawsmith/core';
import { stackOf } from '@drawsmith/core/document';
import { lanesOf } from '@drawsmith/core/edit';
import {
  ariaKeys,
  type ContextMenuRequest,
  formatKeys,
  MIXED,
  type SessionActionName,
  type SessionKeyActionName,
  useAbilities,
  useAction,
  useClipboard,
  useCommand,
  useCommands,
  useContextMenu,
  useDoc,
  useEdge,
  useEdgeEnds,
  useEditorSession,
  useKeymap,
  useKindMenu,
  useStyle,
  useViewport,
} from '@drawsmith/react/edit';
import { Direction } from 'radix-ui';
import * as React from 'react';
import {
  ARRANGING,
  FLIP_CALLS,
  FRAME_CALLS,
  type NamedCall,
  ORDER_CALLS,
  STACK_CALLS,
  TREE_CALLS,
  useArrangeRefusal,
  useFitToContents,
} from '@/components/editor/arrange';
import { useEditorLabels } from '@/components/editor/labels';
import { PIGMENTS, swatchStyle, useSwatches } from '@/components/swatch-picker';
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuRadioGroup,
  ContextMenuRadioItem,
  ContextMenuSeparator,
  ContextMenuShortcut,
  ContextMenuSub,
  ContextMenuSubContent,
  ContextMenuSubTrigger,
  ContextMenuTrigger,
} from '@/components/ui/context-menu';
import { cn } from '@/lib/utils';

/** The menu's width, which a menu opening towards the inline start is
 *  moved back by. */
const MENU_WIDTH = 236;

/** A row that runs a command by name: its label, whether it would do
 *  anything and its keys come from `useCommand`, as the bars' do. A row
 *  for a command the registry lacks is left out. */
function CommandRow({
  command,
  args,
  label,
  call,
}: {
  command: string;
  args?: unknown;
  label?: string;
  /** The id of the named call the row runs, for a command offered
   *  more than one way. */
  call?: string;
}): React.JSX.Element {
  const value = useCommand(command, args);
  const refusal = useArrangeRefusal(!command.endsWith('Selection'));
  const whyId = React.useId();
  // A rearranging row turned off because nothing is placed by hand, or
  // because it would take swimlanes apart, says so, as a template that
  // cannot go beside the diagram does.
  const why = !value.enabled && ARRANGING.has(command) ? refusal : null;
  return (
    <ContextMenuItem
      data-command={command}
      data-call={call}
      disabled={!value.enabled}
      aria-keyshortcuts={value.shortcut?.aria}
      aria-describedby={why ? whyId : undefined}
      title={why ?? undefined}
      onSelect={() => value.run()}
    >
      {label ?? value.label}
      {value.shortcut ? (
        <ContextMenuShortcut>{value.shortcut.label}</ContextMenuShortcut>
      ) : null}
      {why ? (
        <span id={whyId} hidden>
          {why}
        </span>
      ) : null}
    </ContextMenuItem>
  );
}

/** A row that does one of the session's own actions, in `label` when
 *  given, else in the action's own words. */
function ActionRow({
  action,
  label,
}: {
  action: SessionActionName | SessionKeyActionName;
  label?: string | undefined;
}): React.JSX.Element {
  const value = useAction(action);
  return (
    <ContextMenuItem
      data-action={action}
      disabled={!value.enabled}
      aria-keyshortcuts={value.shortcut?.aria}
      onSelect={() => value.run()}
    >
      {label ?? value.label}
      {value.shortcut ? (
        <ContextMenuShortcut>{value.shortcut.label}</ContextMenuShortcut>
      ) : null}
    </ContextMenuItem>
  );
}

/** Zooming to the selection, in the action's own words, with its key. */
function FitSelectionRow(): React.JSX.Element {
  const value = useAction('fitSelection');
  return (
    <ContextMenuItem
      data-action='fit-selection'
      disabled={!value.enabled}
      aria-keyshortcuts={value.shortcut?.aria}
      onSelect={() => value.run()}
    >
      {value.label}
      {value.shortcut ? (
        <ContextMenuShortcut>{value.shortcut.label}</ContextMenuShortcut>
      ) : null}
    </ContextMenuItem>
  );
}

/** Cut and copy, written through the asynchronous clipboard: the browser
 *  sends its own copy and cut events only to what has focus, and the menu
 *  has it. Paste is left out, since the browser hands over the clipboard
 *  only in its own paste event. */
function ClipboardRows(): React.JSX.Element {
  const words = useEditorLabels();
  const clip = useClipboard();
  const { platform } = useKeymap();
  const keys = (k: string) => (
    <ContextMenuShortcut>{formatKeys(k, { platform })}</ContextMenuShortcut>
  );
  return (
    <>
      <ContextMenuItem
        data-action='cut'
        disabled={!clip.canCut}
        aria-keyshortcuts={ariaKeys('Mod+X', { platform })}
        onSelect={() => {
          void clip.cut();
        }}
      >
        {words.cut}
        {keys('Mod+X')}
      </ContextMenuItem>
      <ContextMenuItem
        data-action='copy'
        disabled={!clip.canCopy}
        aria-keyshortcuts={ariaKeys('Mod+C', { platform })}
        onSelect={() => {
          void clip.copy();
        }}
      >
        {words.copy}
        {keys('Mod+C')}
      </ContextMenuItem>
    </>
  );
}

/** The colour of the selection, as a submenu of the pigments: each row is
 *  the pigment's swatch, as the theme draws it, and its name, the one in
 *  use marked. */
function ColourRows(): React.JSX.Element | null {
  const words = useEditorLabels();
  const style = useStyle();
  const swatches = useSwatches();
  const { readOnly } = useAbilities();
  if (!('color' in style.values) || style.count === 0) return null;
  const now = style.values.color;
  const value =
    now === MIXED || now === null || now === undefined ? '' : String(now);
  return (
    <ContextMenuSub>
      <ContextMenuSubTrigger data-action='colour' disabled={readOnly}>
        {words.colour}
      </ContextMenuSubTrigger>
      <ContextMenuSubContent className='min-w-44'>
        <ContextMenuRadioGroup
          value={value}
          onValueChange={next => style.setStyle({ color: next as PaletteKey })}
        >
          {PIGMENTS.map(key => (
            <ContextMenuRadioItem key={key} value={key} data-pigment={key}>
              <span
                aria-hidden='true'
                className='size-3.5 shrink-0 rounded-soft border border-rule'
                style={swatchStyle(swatches[key])}
              />
              {words.pigments?.[key] ?? swatches[key].name}
            </ContextMenuRadioItem>
          ))}
        </ContextMenuRadioGroup>
      </ContextMenuSubContent>
    </ContextMenuSub>
  );
}

/** The four ways of changing what is drawn over what: all the way to the
 *  front, one step forward, one step backward and all the way to the
 *  back. Where a step and its all the way would both take the selection
 *  across the lines they do the same thing in the same words, and the
 *  step's row stands for both. */
function OrderRows(): React.JSX.Element {
  const values = useCommands(ORDER_CALLS);
  const by = new Map(values.map(v => [v.name, v]));
  return (
    <>
      {ORDER_CALLS.map(call => {
        const value = by.get(call.name);
        if (!value) return null;
        if (
          call.whole &&
          value.crossing !== undefined &&
          by.get(call.pair)?.crossing === value.crossing
        )
          return null;
        return <CommandRow key={call.name} command={call.name} />;
      })}
    </>
  );
}

/** For a selection that holds groups or frames: selecting what they
 *  hold, turning each kind into the other, and ungrouping. A frame offers
 *  "Turn into group without frame", a group "Turn into frame". Ungroup
 *  is left to the caller when `ungroup` is false. */
function GroupRows({
  selection,
  ungroup = true,
}: {
  selection: readonly string[];
  ungroup?: boolean;
}): React.JSX.Element | null {
  const words = useEditorLabels();
  const { doc } = useDoc();
  const registered = new Set(useCommands().map(c => c.name));
  const groups = (doc.groups ?? []).filter(g => selection.includes(g.id));
  if (groups.length === 0) return null;
  const frames = groups.some(g => g.frame !== false);
  const plain = groups.some(g => g.frame === false);
  const [toFrame, toGroup] = FRAME_CALLS as [
    (typeof FRAME_CALLS)[number],
    (typeof FRAME_CALLS)[number],
  ];
  return (
    <>
      <ActionRow action='selectContents' />
      {registered.has('setFrame') && plain ? (
        <CommandRow
          command={toFrame.name}
          args={toFrame.args}
          label={words[toFrame.word]}
        />
      ) : null}
      {registered.has('setFrame') && frames ? (
        <CommandRow
          command={toGroup.name}
          args={toGroup.args}
          label={words[toGroup.word]}
        />
      ) : null}
      {registered.has('setCollapsed') && frames ? (
        <CommandRow command='setCollapsed' />
      ) : null}
      <FitToContentsRow selection={selection} />
      {ungroup && registered.has('ungroup') ? (
        <CommandRow command='ungroup' />
      ) : null}
    </>
  );
}

/** Whether every selected element is a frame round lifelines (Mermaid's
 *  `box`), whose Delete takes its lifelines and their messages, so the
 *  menu shows Ungroup, which keeps them, beside it. */
function framesLifelines(
  doc: DiagramDoc,
  selection: readonly string[]
): boolean {
  return (
    selection.length > 0 &&
    selection.every(
      id =>
        (doc.groups ?? []).some(g => g.id === id && g.frame !== false) &&
        doc.nodes.some(n => n.group === id && n.shape === 'lifeline')
    )
  );
}

/** Fit to contents for the selected frames that keep bounds of their
 *  own, left out when none does. */
function FitToContentsRow({
  selection,
}: {
  selection: readonly string[];
}): React.JSX.Element | null {
  const words = useEditorLabels();
  const fit = useFitToContents(selection);
  if (fit.frames.length === 0) return null;
  return (
    <ContextMenuItem
      data-action='fit-to-contents'
      disabled={!fit.enabled}
      onSelect={fit.run}
    >
      {words.fitToContents}
    </ContextMenuItem>
  );
}

/** For a selection of two or more nodes: giving them the first one's
 *  size. */
function NodeRows({
  selection,
}: {
  selection: readonly string[];
}): React.JSX.Element | null {
  const { doc } = useDoc();
  const registered = new Set(useCommands().map(c => c.name));
  const nodes = selection.filter(id => doc.nodes.some(n => n.id === id));
  if (nodes.length < 2 || !registered.has('matchSize')) return null;
  return <CommandRow command='matchSize' />;
}

/** Mirroring the selection across and down, each turned off where it
 *  would do nothing. */
function FlipRows(): React.JSX.Element | null {
  const words = useEditorLabels();
  const registered = new Set(useCommands().map(c => c.name));
  if (!registered.has('flip')) return null;
  return (
    <>
      {FLIP_CALLS.map(c => (
        <CommandRow
          key={c.id}
          call={c.id}
          command={c.name}
          args={c.args}
          label={words[c.word]}
        />
      ))}
    </>
  );
}

/** Which rows of `STACK_CALLS` the one element selected takes: a
 *  member of a stack the next one and the moves, a stack held by a stack
 *  also a member inside it; none for anything else. */
function stackCalls(
  doc: DiagramDoc,
  selection: readonly string[]
): readonly NamedCall[] {
  const id = selection.length === 1 ? selection[0] : undefined;
  if (id === undefined || !stackOf(doc, id)) return [];
  const group = (doc.groups ?? []).find(g => g.id === id);
  if (group?.layout?.name === 'stack') return STACK_CALLS;
  if (group) return [];
  return STACK_CALLS.filter(c => c.name !== 'addChild');
}

/** For one topic of a tree (a mind map, or a document laid out as a
 *  tree): adding a child or a sibling, moving it in the tree and folding
 *  its branch. Shown only where adding a child does something. On a
 *  member of a stack, or a stack held by one, the same commands are
 *  worded for a stack (`STACK_CALLS`). */
function TreeRows({
  selection,
}: {
  selection: readonly string[];
}): React.JSX.Element | null {
  const words = useEditorLabels();
  const { doc } = useDoc();
  const registered = new Set(useCommands().map(c => c.name));
  const add = useCommand('addChild');
  if (!registered.has('addChild') || !add.enabled) return null;
  const stacked = stackCalls(doc, selection);
  if (stacked.length > 0)
    return (
      <>
        {stacked
          .filter(c => registered.has(c.name))
          .map(c => (
            <CommandRow
              key={c.id}
              call={c.id}
              command={c.name}
              args={c.args}
              label={words[c.word]}
            />
          ))}
        <ContextMenuSeparator />
      </>
    );
  const row = (name: string) =>
    registered.has(name) ? <CommandRow command={name} /> : null;
  return (
    <>
      {row('addChild')}
      {row('addSibling')}
      {row('indent')}
      {row('outdent')}
      {registered.has('moveSibling')
        ? TREE_CALLS.map(c => (
            <CommandRow
              key={c.id}
              command={c.name}
              args={c.args}
              label={words[c.word]}
            />
          ))
        : null}
      {row('setCollapsed')}
      <ContextMenuSeparator />
    </>
  );
}

/** The rows a kind adds for its things (`Kind.menu`), shown only when
 *  what the menu is about lies in one unit of the kind, each worded by
 *  the kind and turned off while its command or action would do nothing.
 *  `actions` keeps only the rows that change the selection alone, for a
 *  read-only editor. */
function KindRows({
  selection,
  actions = false,
}: {
  selection: readonly string[];
  actions?: boolean;
}): React.JSX.Element | null {
  const rows = useKindMenu(selection).filter(r => !actions || r.action);
  if (rows.length === 0) return null;
  return (
    <>
      {rows.map(row =>
        row.action ? (
          <ActionRow key={row.action} action={row.action} label={row.label} />
        ) : (
          <CommandRow
            key={`${row.command}:${row.label ?? ''}:${JSON.stringify(row.args) ?? ''}`}
            command={row.command as string}
            args={row.args}
            {...(row.label === undefined ? {} : { label: row.label })}
          />
        )
      )}
      {actions ? null : <ContextMenuSeparator />}
    </>
  );
}

/** The order of the lanes `id` is one of as they are read: top to
 *  bottom, or for columns left to right, or right to left in a document
 *  that reads that way. Empty when `id` is not a swimlane. */
function laneOrder(doc: DiagramDoc, id: string): string[] {
  const set = lanesOf(doc, id);
  if (!set) return [];
  const ids = set.lanes.map(l => l.id);
  return set.axis === 'across' && doc.direction === 'RL' ? ids.reverse() : ids;
}

/** For one swimlane: adding a lane after it, and moving it one place
 *  earlier or later among its lanes. Adding is `frameSelection`, which
 *  adds a lane where one lane is selected, as it adds a column to a
 *  board. */
function LaneRows({
  selection,
}: {
  selection: readonly string[];
}): React.JSX.Element | null {
  const words = useEditorLabels();
  const { doc } = useDoc();
  const registered = new Set(useCommands().map(c => c.name));
  const id = selection.length === 1 ? (selection[0] as string) : undefined;
  const order = id === undefined ? [] : laneOrder(doc, id);
  if (id === undefined || order.length === 0) return null;
  const at = order.indexOf(id);
  return (
    <>
      {registered.has('frameSelection') ? (
        <CommandRow command='frameSelection' label={words.addLane} />
      ) : null}
      {registered.has('moveLane') ? (
        <>
          <CommandRow
            command='moveLane'
            args={{ id, index: at - 1 }}
            label={words.laneEarlier}
          />
          <CommandRow
            command='moveLane'
            args={{ id, index: at + 1 }}
            label={words.laneLater}
          />
        </>
      ) : null}
      <ContextMenuSeparator />
    </>
  );
}

/** On the canvas of a document with swimlanes: a lane added after the
 *  last of the first set, read in order. */
function CanvasLaneRow(): React.JSX.Element | null {
  const words = useEditorLabels();
  const { doc } = useDoc();
  const registered = new Set(useCommands().map(c => c.name));
  const first = (doc.groups ?? []).find(g => lanesOf(doc, g.id));
  const last = first ? laneOrder(doc, first.id).at(-1) : undefined;
  if (!last || !registered.has('frameSelection')) return null;
  return (
    <CommandRow
      command='frameSelection'
      args={{ ids: [last] }}
      label={words.addLane}
    />
  );
}

/** "Clear bends", only for a line that has bends. */
function BendsRow({ id }: { id: string }): React.JSX.Element | null {
  const edge = useEdge(id);
  if (!edge?.waypoints?.length) return null;
  return <CommandRow command='clearWaypoints' />;
}

/** "Reset label place", only for a line whose label was placed by
 *  hand. */
function LabelPlaceRow({ id }: { id: string }): React.JSX.Element | null {
  const words = useEditorLabels();
  const edge = useEdge(id);
  if (edge?.labelAt === undefined) return null;
  return (
    <CommandRow
      command='setLabelAt'
      args={{ id, at: null }}
      label={words.resetLabelPlace}
    />
  );
}

/** "Give the ends back", only for a line with an end set to a side or a
 *  port: both ends left to the router, as one undo step. */
function EndsRow(): React.JSX.Element | null {
  const words = useEditorLabels();
  const ends = useEdgeEnds();
  // An end the diagram sets no side for (a mind map's) is null, and has
  // nothing to give back.
  const automatic = (end: typeof ends.from) =>
    (end?.setting ?? 'automatic') === 'automatic';
  if (!ends.id || (automatic(ends.from) && automatic(ends.to))) return null;
  return (
    <ContextMenuItem
      data-action='giveEndsBack'
      disabled={!ends.enabled}
      onSelect={() => ends.giveBack()}
    >
      {words.giveEndsBack}
    </ContextMenuItem>
  );
}

/** "Merge lines" for a selection that holds two lines or more, and
 *  "Separate lines" only where it would do something. */
function MergeRows({
  selection,
}: {
  selection: readonly string[];
}): React.JSX.Element | null {
  const { doc } = useDoc();
  const registered = new Set(useCommands().map(c => c.name));
  const separate = useCommand('separateEnds');
  const lines = selection.filter(id => doc.edges.some(e => e.id === id));
  return (
    <>
      {lines.length > 1 && registered.has('mergeEnds') ? (
        <CommandRow command='mergeEnds' />
      ) : null}
      {registered.has('separateEnds') && separate.enabled ? (
        <CommandRow command='separateEnds' />
      ) : null}
    </>
  );
}

/** What is asked about: nothing (empty canvas), one edge, or elements. */
function useSubject(
  request: ContextMenuRequest | null
): 'canvas' | 'edge' | 'many' {
  const only =
    request?.selection.length === 1 ? (request.selection[0] as string) : '';
  const edge = useEdge(only);
  if (!request || request.selection.length === 0) return 'canvas';
  return edge ? 'edge' : 'many';
}

/** Copy alone: the half of the clipboard rows that changes nothing. */
function CopyRow(): React.JSX.Element {
  const words = useEditorLabels();
  const clip = useClipboard();
  const { platform } = useKeymap();
  return (
    <ContextMenuItem
      data-action='copy'
      disabled={!clip.canCopy}
      aria-keyshortcuts={ariaKeys('Mod+C', { platform })}
      onSelect={() => {
        void clip.copy();
      }}
    >
      {words.copy}
      <ContextMenuShortcut>
        {formatKeys('Mod+C', { platform })}
      </ContextMenuShortcut>
    </ContextMenuItem>
  );
}

/** The rows of a read-only editor: only what changes nothing, so a menu
 *  of rows that could never be chosen is not offered. On empty canvas,
 *  select all and fit; on anything drawn, copy, selecting what is
 *  connected to it, selecting what a group or frame holds, and fitting the
 *  view to it. */
function ReadOnlyRows({
  subject,
  selection,
}: {
  subject: 'canvas' | 'edge' | 'many';
  selection: readonly string[];
}): React.JSX.Element {
  const words = useEditorLabels();
  const view = useViewport();
  const { doc } = useDoc();
  const groups = (doc.groups ?? []).some(g => selection.includes(g.id));
  if (subject === 'canvas')
    return (
      <>
        <ActionRow action='selectAll' />
        <ContextMenuItem data-action='fit' onSelect={() => view.fit()}>
          {words.fit}
        </ContextMenuItem>
      </>
    );
  return (
    <>
      <CopyRow />
      <ContextMenuSeparator />
      <ActionRow action='selectConnected' />
      <ActionRow action='selectReachable' />
      <KindRows selection={selection} actions />
      {groups ? <ActionRow action='selectContents' /> : null}
      <ContextMenuSeparator />
      <FitSelectionRow />
    </>
  );
}

/** The rows for a request, by what it was asked about. */
function Rows({ request }: { request: ContextMenuRequest }): React.JSX.Element {
  const words = useEditorLabels();
  const view = useViewport();
  const { readOnly } = useAbilities();
  const registered = new Set(useCommands().map(c => c.name));
  const row = (name: string, args?: unknown) =>
    registered.has(name) ? (
      <CommandRow key={name} command={name} args={args} />
    ) : null;
  const subject = useSubject(request);
  const { doc } = useDoc();
  if (readOnly)
    return <ReadOnlyRows subject={subject} selection={request.selection} />;
  if (subject === 'canvas')
    return (
      <>
        <ActionRow action='selectAll' />
        <ContextMenuItem data-action='fit' onSelect={() => view.fit()}>
          {words.fit}
        </ContextMenuItem>
        <ContextMenuSeparator />
        {row('tidy')}
        {row('autoLayout')}
        {row('toggleGrid')}
        <CanvasLaneRow />
      </>
    );
  if (subject === 'edge') {
    const only = request.selection[0] as string;
    return (
      <>
        <KindRows selection={request.selection} />
        <ClipboardRows />
        {row('duplicate')}
        <ContextMenuSeparator />
        {row('reverseEdge')}
        <ColourRows />
        <BendsRow id={only} />
        <LabelPlaceRow id={only} />
        <EndsRow />
        <MergeRows selection={request.selection} />
        <OrderRows />
        <ContextMenuSeparator />
        <ActionRow action='copyStyle' />
        <ActionRow action='pasteStyle' />
        {row('setLocked')}
        <ContextMenuSeparator />
        {row('deleteElements')}
        <ContextMenuSeparator />
        <FitSelectionRow />
      </>
    );
  }
  const lane = laneOrder(doc, request.selection[0] ?? '');
  const lifelineFrames = framesLifelines(doc, request.selection);
  return (
    <>
      <KindRows selection={request.selection} />
      <TreeRows selection={request.selection} />
      <LaneRows selection={request.selection} />
      <ClipboardRows />
      {row('duplicate')}
      <ContextMenuSeparator />
      {row('connectSelected')}
      <MergeRows selection={request.selection} />
      <NodeRows selection={request.selection} />
      <FlipRows />
      <ColourRows />
      <OrderRows />
      <ContextMenuSeparator />
      <ActionRow action='copyStyle' />
      <ActionRow action='pasteStyle' />
      {row('group')}
      {lane.length > 0 && request.selection.length === 1
        ? null
        : row('frameSelection')}
      <GroupRows selection={request.selection} ungroup={!lifelineFrames} />
      {row('setLocked')}
      <ContextMenuSeparator />
      {lifelineFrames ? row('ungroup') : null}
      {row('deleteElements')}
      <ContextMenuSeparator />
      <FitSelectionRow />
    </>
  );
}

/** Where the menu opens, in client pixels: at the pointer, or for a key
 *  beside what it acts on (never over it), on the side the page reads
 *  towards. A right-to-left menu opens towards the left of its point. */
function pointOf(
  request: ContextMenuRequest,
  rtl: boolean
): { x: number; y: number } {
  const box = request.input === 'keyboard' ? request.anchor : undefined;
  if (box)
    return rtl
      ? { x: box.x - 8 - MENU_WIDTH, y: box.y }
      : { x: box.x + box.w + 8, y: box.y };
  return {
    x: rtl ? request.client.x - MENU_WIDTH : request.client.x,
    y: request.client.y,
  };
}

/** What `EditorContextMenu` takes. */
export interface EditorContextMenuProps {
  /** The rows, as a function of the request: absent, the rows for what
   *  was asked about. */
  children?: (request: ContextMenuRequest) => React.ReactNode;
  /** Rows of the host's own after the menu's rows, as a function of the
   *  request: the registry's `ContextMenuItem`s, say. What is asked about
   *  is the menu's `data-subject` (`canvas`, `edge` or `many`). */
  extraRows?: (request: ContextMenuRequest) => React.ReactNode;
  className?: string;
}

/**
 * The context menu the canvas asks for (a right click, a long press, the
 * ContextMenu key or Shift+F10), drawn with the registry's context menu at
 * the pointer, or beside the selection when asked for by key. A right
 * click or the same keys on a row of `ElementList` ask for it too, for
 * that row's element, and focus goes back to the list when it closes. Its rows
 * follow what was asked about: an element, several, an edge or empty
 * canvas; each command row reads its label, state and keys from the same
 * hooks the bars do, and colour is a submenu of the pigments. A read-only
 * editor's menu holds only what changes nothing: select all and fit on
 * empty canvas, and copy, select connected, select all connected and fit
 * selection on anything drawn. Focus goes into the menu as it opens and
 * back to the canvas when it closes.
 */
export function EditorContextMenu({
  children,
  extraRows,
  className,
}: EditorContextMenuProps): React.JSX.Element | null {
  const { request, close } = useContextMenu();
  const editor = useEditorSession();
  const words = useEditorLabels();
  const rtl = Direction.useDirection() === 'rtl';
  const subject = useSubject(request);
  const trigger = React.useRef<HTMLSpanElement>(null);
  // A new request is a new menu, which takes focus again.
  const count = React.useRef(0);
  const seen = React.useRef<ContextMenuRequest | null>(null);
  if (request && request !== seen.current) count.current += 1;
  seen.current = request;
  // A menu asked for outside the canvas (a row of the element list)
  // gives focus back to what had it there.
  const from = React.useRef<HTMLElement | null>(null);
  const giveBack = React.useCallback(() => {
    const to = from.current;
    if (to?.isConnected) to.focus();
    else editor?.focus();
  }, [editor]);

  // The registry's context menu opens from a `contextmenu` event on its
  // trigger, so the request is handed to it as one, at the point worked
  // out above.
  React.useLayoutEffect(() => {
    const el = trigger.current;
    if (!request || !el) return;
    const had = document.activeElement;
    from.current =
      request.outside && had instanceof HTMLElement && had !== document.body
        ? had
        : null;
    const at = pointOf(request, rtl);
    el.dispatchEvent(
      new MouseEvent('contextmenu', {
        bubbles: true,
        cancelable: true,
        clientX: Math.max(0, at.x),
        clientY: at.y,
      })
    );
  }, [request, rtl]);

  // A menu asked for by a long press opens while the finger is down. When
  // it lifts, the browser follows the touch with mouse events at the same
  // point, and their press would take focus from the menu to the canvas
  // under it: that press is kept from moving focus while the menu is open,
  // until the click that ends the touch.
  React.useEffect(() => {
    if (request?.input !== 'touch') return;
    const keep = (e: MouseEvent) => {
      if (e.target instanceof Element && e.target.closest('.drawsmith-diagram'))
        e.preventDefault();
    };
    const done = () => {
      window.removeEventListener('mousedown', keep, true);
      window.removeEventListener('click', done, true);
    };
    window.addEventListener('mousedown', keep, true);
    window.addEventListener('click', done, true);
    return done;
  }, [request]);

  if (!request) return null;
  const extra = extraRows?.(request);
  return (
    <ContextMenu
      key={count.current}
      modal={false}
      onOpenChange={open => {
        if (open) return;
        close();
        // Focus goes back to the canvas, unless the press that closed the
        // menu gave it to something else.
        requestAnimationFrame(() => {
          const now = document.activeElement;
          if (!now || now === document.body || !now.isConnected) giveBack();
        });
      }}
    >
      <ContextMenuTrigger asChild>
        <span
          ref={trigger}
          aria-hidden='true'
          className='pointer-events-none fixed top-0 size-0'
        />
      </ContextMenuTrigger>
      <ContextMenuContent
        aria-label={words.menu(request.selection.length)}
        data-subject={subject}
        className={cn('w-[236px] min-w-0', className)}
        onCloseAutoFocus={event => {
          event.preventDefault();
          // A row that opened a text field (Add child) keeps it focused.
          if (!document.activeElement?.closest('.drawsmith-text-field'))
            giveBack();
        }}
      >
        {children ? children(request) : <Rows request={request} />}
        {extra ? (
          // A host's own rows, set off from the menu's by a rule.
          <>
            <ContextMenuSeparator />
            {extra}
          </>
        ) : null}
      </ContextMenuContent>
    </ContextMenu>
  );
}
