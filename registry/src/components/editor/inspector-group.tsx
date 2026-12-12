'use client';

// The inspector's sections for a group or a frame, a node's link, and
// arranging the selection.

import { type Id, isUsableLink, LIMITS } from '@drawsmith/core';
import { editingOf, lockedBy } from '@drawsmith/core/document';
import {
  lookup,
  type StoreState,
  setCollapsed,
  setFrame,
} from '@drawsmith/core/edit';
import {
  MIXED,
  useCommand,
  useCommands,
  useLabels,
  useRunCommand,
  useStyle,
  useUndoStep,
} from '@drawsmith/react/edit';
import * as React from 'react';
import {
  ALIGN_CALLS,
  lockedWithName,
  ORDER_CALLS,
  useFitToContents,
} from '@/components/editor/arrange';
import { BarButton } from '@/components/editor/bar-button';
import {
  ChoiceField,
  InspectorSection,
  NumberField,
  TextField,
  useRead,
} from '@/components/editor/fields';
import {
  Allowed,
  useRun,
  useSetStyle,
} from '@/components/editor/inspector-parts';
import { useEditorLabels } from '@/components/editor/labels';
import { usePages } from '@/components/editor/pages';
import { AlignBottomIcon } from '@/components/icons/align-bottom';
import { AlignMiddleIcon } from '@/components/icons/align-middle';
import { AlignTopIcon } from '@/components/icons/align-top';
import { EyeIcon } from '@/components/icons/eye';
import { EyeOffIcon } from '@/components/icons/eye-off';
import type { IconProps } from '@/components/icons/icon';
import { LockIcon } from '@/components/icons/lock';
import { UnlockIcon } from '@/components/icons/unlock';
import { Button } from '@/components/ui/button';
import { Toggle } from '@/components/ui/toggle';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { Toolbar } from '@/components/ui/toolbar';

/** Whether `text`, trimmed, is a link a document keeps: the rule the
 *  document's own reader applies. */
export function usableLink(text: string): boolean {
  return isUsableLink(text.trim());
}

/** A group's or a frame's own fields: whether it is a group (not drawn)
 *  or a frame (drawn), as a choice of two, each with what it means in one
 *  line and the chosen one marked, one undo step to change; for a frame
 *  whether it is collapsed; and how it stacks its members. Nothing for a
 *  region (a group whose own rule draws what it holds, as a mind map on
 *  the canvas). */
export function GroupSection({ id }: { id: Id }): React.JSX.Element | null {
  const words = useEditorLabels();
  const run = useRun();
  const kind = useRead(s => {
    const found = lookup(s.doc, id);
    if (found?.kind !== 'group') return undefined;
    // A region's rule draws what it holds: it is neither a group a
    // person frames nor a stack.
    if (found.el.layout && found.el.layout.name !== 'stack') return undefined;
    if (found.el.frame === false) return 'group';
    return found.el.collapsed === true ? 'collapsed' : 'frame';
  });
  const label = React.useId();
  if (kind === undefined) return null;
  const frame = kind !== 'group';
  const choices = [
    { value: 'group', name: words.group, note: words.groupNote },
    { value: 'frame', name: words.frame, note: words.frameNote },
  ] as const;
  return (
    <InspectorSection
      title={frame ? words.frame : words.group}
      data-section='frame'
      data-kind={frame ? 'frame' : 'group'}
    >
      <div
        data-slot='inspector-field'
        data-field='frame'
        className='grid gap-1'
      >
        <span id={label} className='text-meta leading-snug text-ink-soft'>
          {words.groupOrFrame}
        </span>
        <ToggleGroup
          type='single'
          aria-labelledby={label}
          data-slot='group-or-frame'
          value={frame ? 'frame' : 'group'}
          onValueChange={next => {
            if (next === 'frame' || next === 'group')
              if ((next === 'frame') !== frame)
                run(setFrame, { ids: [id], frame: next === 'frame' });
          }}
          className='grid w-full grid-cols-2'
        >
          {choices.map(c => (
            <ToggleGroupItem
              key={c.value}
              value={c.value}
              data-value={c.value}
              aria-describedby={`${label}-${c.value}`}
              className='h-auto flex-col items-start gap-0.5 whitespace-normal px-2 py-1.5 text-start'
            >
              <span className='text-body font-medium'>{c.name}</span>
              <span
                id={`${label}-${c.value}`}
                className='text-meta leading-snug text-ink-soft in-data-[state=on]:text-current'
              >
                {c.note}
              </span>
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </div>
      {frame ? (
        <Toggle
          data-field='collapsed'
          pressed={kind === 'collapsed'}
          onPressedChange={on =>
            run(setCollapsed, { ids: [id], collapsed: on })
          }
          className='h-8 w-fit justify-start border-rule-strong edge-line px-2'
        >
          {words.collapsed}
        </Toggle>
      ) : null}
      <StackField id={id} />
      <FitToContentsButton id={id} />
    </InspectorSection>
  );
}

/** Fit to contents for one frame, shown only while it keeps bounds of its
 *  own. */
function FitToContentsButton({ id }: { id: Id }): React.JSX.Element | null {
  const words = useEditorLabels();
  const ids = React.useMemo(() => [id], [id]);
  const fit = useFitToContents(ids);
  if (fit.frames.length === 0) return null;
  return (
    <Button
      variant='plain'
      size='sm'
      data-action='fit-to-contents'
      disabled={!fit.enabled}
      onClick={fit.run}
      className='w-fit'
    >
      {words.fitToContents}
    </Button>
  );
}

/** The gap a stack leaves between members when it gives none, shown in
 *  the empty field. */
const DEFAULT_GAP = 16;

/** How a group or frame stacks its members: None, Down or Across, each
 *  one `setStack` step, and while it stacks the gap between members, a
 *  run of arrow keys one step. Not offered where the diagram's layout
 *  sets every place itself, since a stack is not drawn there. */
function StackField({ id }: { id: Id }): React.JSX.Element | null {
  const words = useEditorLabels();
  const commands = useRunCommand();
  const step = useUndoStep();
  const offered = useRead(s => editingOf(s.doc, id, s).byPosition);
  const stack = useRead(s => {
    const found = lookup(s.doc, id);
    return found?.kind === 'group' && found.el.layout?.name === 'stack'
      ? found.el.layout
      : undefined;
  });
  const label = React.useId();
  if (!offered) return null;
  const axis = stack ? (stack.axis ?? 'down') : 'none';
  const ways = ['none', 'down', 'across'] as const;
  return (
    <div
      data-slot='inspector-field'
      data-field='stack'
      data-value={axis}
      className='grid gap-1'
    >
      <span id={label} className='text-meta leading-snug text-ink-soft'>
        {words.stack}
      </span>
      <ToggleGroup
        type='single'
        aria-labelledby={label}
        value={axis}
        onValueChange={next => {
          const way = ways.find(w => w === next);
          if (way && way !== axis)
            commands.run('setStack', {
              ids: [id],
              axis: way === 'none' ? null : way,
            });
        }}
        className='grid w-full grid-cols-3'
      >
        {ways.map(way => (
          <ToggleGroupItem key={way} value={way} data-value={way}>
            {words.stackAxes[way]}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
      {stack ? (
        <NumberField
          data-field='stack-gap'
          label={words.stackGap}
          value={stack.gap ?? null}
          min={0}
          max={LIMITS.inset}
          clearable
          placeholder={String(DEFAULT_GAP)}
          onCommit={(gap, continued) =>
            step(continued, options =>
              commands.run(
                'setStack',
                { ids: [id], gap: gap === null ? null : Math.round(gap) },
                options
              )
            )
          }
          className='mt-1.5'
        />
      ) : null}
    </div>
  );
}

/** A node's link, read and set as a style field of the one node
 *  selected, and said to be unusable in words when it cannot be one. */
export function LinkSection(): React.JSX.Element | null {
  const words = useEditorLabels();
  const { values } = useStyle();
  const set = useSetStyle();
  const locked = useRead(s =>
    s.selection.some(id => lockedBy(s.doc, id) !== undefined)
  );
  const pages = usePages();
  if (!('link' in values)) return null;
  const link = values.link === MIXED ? '' : (values.link ?? '');
  // With pages, the file's pages are offered by name, and a link to one
  // is followed from here, as the canvas follows none while editing.
  const linked = pages ? pages.linkedPage(link) : undefined;
  return (
    <InspectorSection data-section='link'>
      <Allowed on={!locked}>
        <TextField
          data-field='link'
          label={words.link}
          value={link}
          dir='ltr'
          problem={text =>
            text.trim() === '' || usableLink(text)
              ? undefined
              : words.linkUnusable
          }
          onCommit={text => set({ link: text.trim() || null })}
        />
        {pages ? (
          <ChoiceField
            field='link-page'
            label={words.linkToPage}
            className='mt-2'
            value={values.link === MIXED ? MIXED : (linked?.id ?? null)}
            byDefault={words.linkNoPage}
            options={pages.file.pages.map(p => ({
              value: p.id,
              label: pages.nameOf(p),
            }))}
            onChange={id => {
              if (id !== null) set({ link: pages.linkTo(id) });
              else if (linked) set({ link: null });
            }}
          />
        ) : null}
      </Allowed>
      {pages && linked ? (
        <Button
          variant='plain'
          size='sm'
          data-action='go-to-page'
          className='mt-2 justify-self-start'
          onClick={() => pages.follow(link)}
        >
          {words.goToPage(pages.nameOf(linked))}
        </Button>
      ) : null}
    </InspectorSection>
  );
}

const ALIGN_ICONS_BY_ID: Readonly<
  Record<string, (props: IconProps) => React.JSX.Element>
> = {
  'align-top': AlignTopIcon,
  'align-middle': AlignMiddleIcon,
  'align-bottom': AlignBottomIcon,
};

/** Whether something is selected and every selected element has `key`
 *  set. */
function allSelected(state: StoreState, key: 'locked' | 'hidden'): boolean {
  return (
    state.selection.length > 0 &&
    state.selection.every(id => lookup(state.doc, id)?.el[key] === true)
  );
}

/** The name of the group whose lock holds the one selected element
 *  still, named as the inspector's heading names it, or null when the
 *  element is not held by a group round it (`lockedBy`). */
function useLockedThrough(): string | null {
  const labels = useLabels();
  return useRead(s => {
    const one = s.selection.length === 1 ? s.selection[0] : undefined;
    return one === undefined ? null : lockedWithName(s.doc, one, labels);
  });
}

/** Align and space evenly when there are enough to, the four ways of
 *  changing what is drawn over what (all the way to the front, one step
 *  forward, one step backward, all the way to the back, each off only
 *  when it would change nothing), lock and hide: one small toolbar, one
 *  tab stop. */
export function ArrangeSection({
  count,
}: {
  count: number;
}): React.JSX.Element {
  const words = useEditorLabels();
  const values = useCommands(ALIGN_CALLS);
  const order = useCommands(ORDER_CALLS);
  const lock = useCommand('setLocked');
  const hide = useCommand('setHidden');
  const locked = useRead(s => allSelected(s, 'locked'));
  const hidden = useRead(s => allSelected(s, 'hidden'));
  const through = useLockedThrough();
  return (
    <InspectorSection title={words.groupArrange} data-section='arrange'>
      <Toolbar
        aria-label={words.groupArrange}
        className='h-auto min-h-0 flex-wrap gap-0.5 border-0 bg-transparent p-0'
      >
        {count >= 2
          ? ALIGN_CALLS.map((call, i) => {
              const value = values[i];
              const Icon = call.Icon ?? ALIGN_ICONS_BY_ID[call.id];
              if (!value || !Icon) return null;
              if (call.name === 'distribute' && count < 3) return null;
              return (
                <BarButton
                  key={call.id}
                  data-command={call.id}
                  label={words[call.word]}
                  icon={<Icon />}
                  shortcut={value.shortcut}
                  enabled={value.enabled}
                  onClick={() => value.run()}
                />
              );
            })
          : null}
        {ORDER_CALLS.map(call => {
          const value = order.find(v => v.name === call.name);
          if (!value) return null;
          return (
            <BarButton
              key={call.name}
              data-command={call.name}
              label={value.label}
              icon={<call.Icon />}
              shortcut={value.shortcut}
              enabled={value.enabled}
              onClick={() => value.run()}
            />
          );
        })}
        <BarButton
          data-command='setLocked'
          label={locked ? words.unlock : words.lock}
          icon={locked ? <LockIcon /> : <UnlockIcon />}
          shortcut={lock.shortcut}
          enabled={lock.enabled}
          pressed={locked}
          onClick={() => lock.run()}
        />
        <BarButton
          data-command='setHidden'
          label={hidden ? words.show : words.hide}
          icon={hidden ? <EyeOffIcon /> : <EyeIcon />}
          shortcut={hide.shortcut}
          enabled={hide.enabled}
          pressed={hidden}
          onClick={() => hide.run()}
        />
      </Toolbar>
      {through === null ? null : (
        <p
          data-slot='inspector-note'
          data-field='locked-by'
          className='mt-1.5 text-meta leading-snug text-ink-soft'
        >
          {words.lockedWith(through)}
        </p>
      )}
    </InspectorSection>
  );
}
