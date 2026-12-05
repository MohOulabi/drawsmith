// "Add next step": a button that floats below the one selected step and
// adds a step of the type chosen after it, from the step's first out with
// room to the new step's first in. It is the connected-node command, so
// the types' connection rule (canConnect) still decides, and it is one
// undo step. It sits by the step through useAnchor, as the registry's
// selection bar does, and reads everything through `stepTypes`.

import type { Side } from '@drawsmith/core';
import {
  type CommandCall,
  useAbilities,
  useAnchor,
  useCommands,
  useDoc,
  useNode,
  useSelection,
} from '@drawsmith/react/edit';
import type { StepTypes } from '@drawsmith/workflow';
import * as React from 'react';
import { createPortal } from 'react-dom';
import { BarButton } from '@/components/editor/bar-button';
import { useFloatingPart } from '@/components/editor/floating';
import { PlusIcon } from '@/components/icons/plus';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { usePortalContainer } from '@/components/ui/portal-container';
import { Toolbar } from '@/components/ui/toolbar';

/** Screen pixels between the step and the button: past the step's own
 *  points, which a selected step shows just outside it. */
const GAP = 32;

/** The side a new step goes on, by the way the flow runs. */
const AHEAD: Readonly<Record<string, Side>> = {
  LR: 'right',
  RL: 'left',
  TB: 'bottom',
  BT: 'top',
};

/** The button's words. */
export interface NextStepWords {
  /** The button's and the menu's name. */
  nextStep: string;
  /** The button's name while every out of the step is full. */
  full: string;
}

/** The button beside the selected step, and the types it offers. */
export function NextStep({
  stepTypes,
  offers,
  icon,
  words,
}: {
  stepTypes: StepTypes;
  /** The types offered after a step of `type`. Absent: every type a line
   *  may arrive at. */
  offers?: (stepType: string) => readonly string[];
  /** A type's icon in the menu. Absent: none. */
  icon?: (stepType: string) => React.ReactNode;
  words: NextStepWords;
}): React.JSX.Element {
  const { ids } = useSelection();
  const node = useNode(ids.length === 1 ? (ids[0] as string) : '');
  const { doc } = useDoc();
  const { readOnly } = useAbilities();
  const container = usePortalContainer();
  const stepType = stepTypes.typeOf(node ?? undefined);
  const outs =
    node && stepType !== undefined ? stepTypes.portsOf(node).outs : [];
  const free =
    node && stepType !== undefined
      ? stepTypes.freePorts(doc, node.id).outs[0]?.name
      : undefined;
  const side = AHEAD[stepTypes.direction] ?? 'right';
  const offered = React.useMemo(
    () =>
      stepType === undefined
        ? []
        : (offers?.(stepType) ??
          Object.keys(stepTypes.byName).filter(
            k =>
              stepTypes.portsOf({ id: '', ...stepTypes.newStep(k) }).ins
                .length > 0
          )),
    [stepTypes, stepType, offers]
  );
  const calls = React.useMemo(
    (): CommandCall[] =>
      offered.map(k => {
        const made = stepTypes.newStep(k);
        return {
          name: 'addConnectedNode',
          args: {
            id: node?.id,
            side,
            node: made,
            fromPort: free,
            toPort: stepTypes.portsOf({ id: '', ...made }).ins[0]?.name,
          },
        };
      }),
    [stepTypes, offered, node?.id, side, free]
  );
  const values = useCommands(calls);
  const anchor = useAnchor({
    by: node && outs.length > 0 && !readOnly ? { id: node.id } : null,
    // Below the step: beside it, along the flow, the next column is
    // close and the step's outs are there.
    side: 'bottom',
    gap: GAP,
    hideWhileEditing: true,
  });
  const element = React.useRef<HTMLDivElement | null>(null);
  const ref = React.useCallback(
    (el: HTMLDivElement | null) => {
      element.current = el;
      anchor.ref(el);
    },
    [anchor.ref]
  );
  const shown = anchor.side !== null;
  const host = useFloatingPart({
    order: 0,
    element: () => (shown ? element.current : null),
    focus: () => {
      const button = element.current?.querySelector<HTMLElement>('button');
      if (!shown || !button) return false;
      button.focus();
      return true;
    },
  });
  const enabled = free !== undefined && values.some(v => v.enabled);
  const out = (
    <div ref={ref} data-next-step className='pointer-events-none z-30'>
      {shown ? (
        <Toolbar
          aria-label={words.nextStep}
          tabIndex={-1}
          className='pointer-events-auto min-h-0 rounded-soft border border-rule-strong bg-ground-raised p-0.5 [animation:lw-fade-in_var(--lw-duration-in)_var(--lw-ease)] motion-reduce:animate-none'
          onKeyDown={e => {
            // Keys from the menu, drawn elsewhere, reach here through React;
            // only the button's own are the bar's.
            if (
              !(e.target instanceof Node) ||
              !e.currentTarget.contains(e.target)
            )
              return;
            if (e.key === 'Escape') {
              e.preventDefault();
              host?.back();
            }
          }}
        >
          {/* With no way out left the button only says why: it stays in
              reach for its tooltip and opens nothing. */}
          <DropdownMenu open={enabled ? undefined : false}>
            <DropdownMenuTrigger asChild>
              <BarButton
                data-action='next-step'
                label={free ? words.nextStep : words.full}
                tooltip='above'
                icon={<PlusIcon />}
                enabled={enabled}
              />
            </DropdownMenuTrigger>
            <DropdownMenuContent
              side='bottom'
              align='start'
              sideOffset={8}
              aria-label={words.nextStep}
              className='min-w-44'
            >
              {offered.map((k, i) => {
                const value = values[i];
                return (
                  <DropdownMenuItem
                    key={k}
                    data-step-type={k}
                    disabled={!value?.enabled}
                    onSelect={() => value?.run()}
                  >
                    {icon?.(k)}
                    {stepTypes.labelOf(k)}
                  </DropdownMenuItem>
                );
              })}
            </DropdownMenuContent>
          </DropdownMenu>
        </Toolbar>
      ) : null}
    </div>
  );
  return container ? createPortal(out, container) : out;
}
