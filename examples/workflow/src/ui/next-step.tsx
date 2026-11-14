// "Add next step": a button that floats below the one selected step and
// adds a step of the kind chosen after
// it, from the step's first free output to the new step's input. It is the
// connected-node command with the workflow's own points, so the workflow's
// rules (canConnect) still decide, and it is one undo step. It sits by the
// step through useAnchor, as the registry's selection bar does.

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
import type { Words } from '../words';
import { INPUT, KIND_INFO, KINDS, kindOf, newStep } from '../workflow/kinds';
import { KIND_ICONS } from './step-card';

/** The kinds a next step may be: every kind a line may arrive at. */
const NEXT_KINDS = KINDS.filter(kind => kind !== 'trigger');

/** Screen pixels between the step and the button: past the step's own
 *  points, which a selected step shows just outside it. */
const GAP = 32;

/** The button beside the selected step, and the kinds it offers. */
export function NextStep({ words }: { words: Words }): React.JSX.Element {
  const { ids } = useSelection();
  const node = useNode(ids.length === 1 ? (ids[0] as string) : '');
  const { doc } = useDoc();
  const { readOnly } = useAbilities();
  const container = usePortalContainer();
  const kind = kindOf(node ?? undefined);
  const outputs = kind ? KIND_INFO[kind].outputs : [];
  // The first output no line leaves yet: the workflow takes one line from
  // each.
  const free = outputs.find(
    port => !doc.edges.some(e => e.from === node?.id && e.fromPort === port)
  );
  const side: Side = doc.direction === 'RL' ? 'left' : 'right';
  const calls = React.useMemo(
    (): CommandCall[] =>
      NEXT_KINDS.map(k => ({
        name: 'addConnectedNode',
        args: {
          id: node?.id,
          side,
          node: newStep(k, words.newStep[k]),
          fromPort: free,
          toPort: INPUT,
        },
      })),
    [node?.id, side, free, words]
  );
  const values = useCommands(calls);
  const anchor = useAnchor({
    by: node && outputs.length > 0 && !readOnly ? { id: node.id } : null,
    // Below the step: beside it, along the flow, the next column is
    // close and the step's outputs are there.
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
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <BarButton
                data-action='next-step'
                label={free ? words.nextStep : words.reasons.outputUsed}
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
              {NEXT_KINDS.map((k, i) => {
                const Icon = KIND_ICONS[k];
                const value = values[i];
                return (
                  <DropdownMenuItem
                    key={k}
                    data-step-kind={k}
                    disabled={!value?.enabled}
                    onSelect={() => value?.run()}
                  >
                    <Icon />
                    {words.kinds[k]}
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
