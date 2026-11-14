'use client';

import {
  type NewNodeRequest,
  type NodeSpec,
  useDoc,
  useEditorSession,
  useNewNodeRequest,
  useShapes,
} from '@drawsmith/react/edit';
import { Direction } from 'radix-ui';
import * as React from 'react';
import { useEditorLabels } from '@/components/editor/labels';
import { ShapePreview } from '@/components/editor/shape-preview';
import { RAIL_SHAPES } from '@/components/editor/tool-rail';
import {
  Popover,
  PopoverAnchor,
  PopoverContent,
} from '@/components/ui/popover';
import { cn } from '@/lib/utils';

/** One thing the picker offers to make. */
export interface NodeChoice {
  /** Unique among the choices. */
  readonly id: string;
  /** Its name, said for it and shown as its tooltip. */
  readonly label: string;
  /** The node it makes. */
  readonly node: NodeSpec;
  /** What its button shows. */
  readonly icon: React.ReactNode;
}

/** What `NodePicker` takes. */
export interface NodePickerProps {
  /** What it offers. Absent: the shapes the tool rail shows, drawn from
   *  their previews. The choice that makes the shape the line was drawn
   *  from comes first either way. */
  choices?: readonly NodeChoice[];
  className?: string;
}

/** The rail's shapes as choices. */
function useShapeChoices(): readonly NodeChoice[] {
  const all = useShapes();
  return React.useMemo(() => {
    const by = new Map<string, (typeof all)[number]>(all.map(s => [s.name, s]));
    return RAIL_SHAPES.flatMap(([name]): NodeChoice[] => {
      const shape = by.get(name);
      return shape
        ? [
            {
              id: name,
              label: shape.label,
              node: { shape: shape.name },
              icon: <ShapePreview shape={shape} size={24} />,
            },
          ]
        : [];
    });
  }, [all]);
}

/** `choices` with the one making `shape` first. */
function sourceFirst(
  choices: readonly NodeChoice[],
  shape: string
): readonly NodeChoice[] {
  const at = choices.findIndex(c => (c.node.shape ?? 'rect') === shape);
  if (at <= 0) return choices;
  const out = [...choices];
  out.unshift(...out.splice(at, 1));
  return out;
}

/** The keys that move between choices, with the arrows across the row
 *  mirrored for a page read from the right. */
function step(key: string, rtl: boolean): number {
  if (key === 'ArrowDown') return 1;
  if (key === 'ArrowUp') return -1;
  if (key === 'ArrowRight') return rtl ? -1 : 1;
  if (key === 'ArrowLeft') return rtl ? 1 : -1;
  return 0;
}

/**
 * What to make where a new line was dropped on empty canvas: a small row
 * of choices at the drop point, the shape the line came from first and
 * focused. A click, or the arrow keys and Enter, makes it there,
 * connected, with its text field open; Escape or a press anywhere else
 * closes it with nothing made, and the canvas has the keys again. It
 * listens for the request (`useNewNodeRequest`), so while it is in the
 * page such a drop asks for a choice. A popover in the shell's portal,
 * keeping its direction and theme.
 */
export function NodePicker({
  choices,
  className,
}: NodePickerProps): React.JSX.Element | null {
  const { request } = useNewNodeRequest();
  const shapes = useShapeChoices();
  if (!request) return null;
  return (
    <OpenPicker
      // A new request is a new picker, which takes focus again.
      key={`${request.at.x} ${request.at.y} ${request.from.id}`}
      request={request}
      choices={choices ?? shapes}
      {...(className ? { className } : {})}
    />
  );
}

function OpenPicker({
  request,
  choices,
  className,
}: {
  request: NewNodeRequest;
  choices: readonly NodeChoice[];
  className?: string;
}): React.JSX.Element {
  const words = useEditorLabels();
  const editor = useEditorSession();
  const { doc } = useDoc();
  const rtl = Direction.useDirection() === 'rtl';
  const source = doc.nodes.find(n => n.id === request.from.id);
  const shown = sourceFirst(choices, source?.shape ?? 'rect');
  const buttons = React.useRef<(HTMLButtonElement | null)[]>([]);
  const [active, setActive] = React.useState(0);
  const done = React.useRef(false);

  const close = () => {
    if (done.current) return;
    done.current = true;
    request.cancel();
    editor?.focus();
  };
  const choose = (c: NodeChoice) => {
    if (done.current) return;
    done.current = true;
    request.complete(c.node);
    // The new node's field takes focus once it is drawn; until then, and
    // when it cannot open, the canvas has the keys.
    editor?.focus();
  };
  const move = (to: number) => {
    const n = shown.length;
    const next = ((to % n) + n) % n;
    setActive(next);
    buttons.current[next]?.focus();
  };

  return (
    <Popover
      open
      onOpenChange={open => {
        if (!open) close();
      }}
    >
      <PopoverAnchor asChild>
        <span
          aria-hidden='true'
          className='pointer-events-none fixed size-0'
          style={{ left: request.client.x, top: request.client.y }}
        />
      </PopoverAnchor>
      <PopoverContent
        data-slot='node-picker'
        side='bottom'
        align='start'
        sideOffset={8}
        aria-label={words.nodePicker}
        className={cn('w-auto gap-0 p-1', className)}
        onOpenAutoFocus={event => {
          event.preventDefault();
          buttons.current[0]?.focus();
        }}
        onCloseAutoFocus={event => event.preventDefault()}
      >
        <div
          role='listbox'
          aria-label={words.nodePicker}
          aria-orientation='horizontal'
          className='flex flex-wrap items-center gap-0.5'
          onKeyDown={event => {
            const by = step(event.key, rtl);
            if (by !== 0) {
              event.preventDefault();
              move(active + by);
            } else if (event.key === 'Home') {
              event.preventDefault();
              move(0);
            } else if (event.key === 'End') {
              event.preventDefault();
              move(shown.length - 1);
            }
          }}
        >
          {shown.map((c, i) => (
            <button
              key={c.id}
              ref={el => {
                buttons.current[i] = el;
              }}
              type='button'
              role='option'
              aria-selected={i === active}
              aria-label={c.label}
              title={c.label}
              tabIndex={i === active ? 0 : -1}
              data-slot='node-picker-option'
              data-choice={c.id}
              className={cn(
                'inline-flex size-9 cursor-pointer items-center justify-center rounded-soft edge-line border-transparent bg-transparent text-ink',
                'transition-[color,background-color,border-color] duration-(--lw-duration-state) ease-calm',
                'outline-none focus-visible:focus-ring',
                'hover:border-rule hover:bg-ground-raised hover:text-hand-ink',
                'aria-selected:border-rule aria-selected:bg-ground-raised'
              )}
              onFocus={() => setActive(i)}
              onClick={() => choose(c)}
            >
              {c.icon}
            </button>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  );
}
