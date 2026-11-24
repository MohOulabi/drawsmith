'use client';

import {
  type NodeSpec,
  type ShapeOption,
  TEXT_TOOL,
  useAbilities,
  useCommand,
  useIcons,
  usePlace,
  useShapes,
  useTool,
} from '@drawsmith/react/edit';
import { Direction } from 'radix-ui';
import * as React from 'react';
import { BarButton, type BarButtonProps } from '@/components/editor/bar-button';
import { IconPicture } from '@/components/editor/icon-picker';
import {
  type ShapeCategoryName,
  useEditorLabels,
} from '@/components/editor/labels';
import { ShapePreview } from '@/components/editor/shape-preview';
import { ConnectManyIcon } from '@/components/icons/connect-many';
import { ConnectorIcon } from '@/components/icons/connector';
import { FrameIcon } from '@/components/icons/frame';
import { MoreIcon } from '@/components/icons/more';
import { PanIcon } from '@/components/icons/pan';
import { SearchIcon } from '@/components/icons/search';
import { SelectIcon } from '@/components/icons/select';
import { TextIcon } from '@/components/icons/text';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
import { Toolbar, ToolbarSeparator } from '@/components/ui/toolbar';
import { cn } from '@/lib/utils';

/** The shapes the rail shows, with the width each preview is drawn at:
 *  the ones nearly every diagram uses. Every other shape is one press
 *  away under "More shapes". */
export const RAIL_SHAPES: readonly (readonly [string, number])[] = [
  ['rect', 24],
  ['round', 24],
  ['stadium', 24],
  ['diamond', 22],
  ['ellipse', 24],
  ['cylinder', 20],
  ['note', 22],
];

/** The text element the text tool drags in. */
const TEXT_SPEC: NodeSpec = { shape: 'text' };

/** The engine's categories in the order the popover lists them; a
 *  host's own shapes that name none (`custom`) come last. */
const CATEGORY_ORDER: readonly ShapeCategoryName[] = [
  'basic',
  'flowchart',
  'state',
  'uml',
  'general',
  'custom',
];

/** How far a press on a shape in the popover moves before it is a drag,
 *  which closes the popover so the canvas is in sight. */
const DRAG_SLOP = 4;

function specOf(shape: ShapeOption): NodeSpec {
  return { shape: shape.name };
}

/** Text as it is matched: accents and case ignored. */
function fold(text: string): string {
  return text.normalize('NFKD').replace(/\p{M}/gu, '').toLocaleLowerCase();
}

/** The pointer and key handling every control that adds a node shares: a
 *  press starts a drag in, a click arms the node (or lets go of it when it
 *  was armed), and a click from the keyboard adds one in the middle of the
 *  view. */
export function usePlaceHandlers(
  spec: NodeSpec,
  armed: boolean
): {
  onPointerDown(event: React.PointerEvent<HTMLElement>): void;
  onClick(event: React.MouseEvent<HTMLElement>): void;
} {
  const { begin, arm, add, cancel } = usePlace();
  const armedAtPress = React.useRef(false);
  return {
    onPointerDown(event: React.PointerEvent<HTMLElement>) {
      if (event.button !== 0) return;
      armedAtPress.current = armed;
      begin(spec, event);
    },
    onClick(event: React.MouseEvent<HTMLElement>) {
      // A click with no pointer behind it is Enter or Space.
      if (event.detail === 0) add(spec);
      else if (armedAtPress.current) cancel();
      else arm(spec);
      armedAtPress.current = false;
    },
  };
}

/** What `RailItem` takes. */
export interface RailItemProps {
  /** The node it adds. */
  spec: NodeSpec;
  /** Its name, read out and shown in the tooltip. */
  label: string;
  icon: React.ReactNode;
  /** The key that arms it, shown in the tooltip. */
  shortcut?: BarButtonProps['shortcut'];
  className?: string;
  [data: `data-${string}`]: string | undefined;
}

/** Where a shape is offered and how it stands, for `renderShape`. */
export interface ShapeItemState {
  /** In the rail itself, or in the list under "More shapes". */
  readonly place: 'rail' | 'more';
  /** Whether the next press on the canvas places it. */
  readonly armed: boolean;
  /** Whether the list's keys are on it (always false in the rail). */
  readonly active: boolean;
}

/** Draws a shape's item: in the rail its picture, in the list under "More
 *  shapes" the whole row inside the option. */
export type RenderShape = (
  shape: ShapeOption,
  state: ShapeItemState
) => React.ReactNode;

/**
 * One thing to add in the rail, pressed while it is armed: a press arms it
 * for the next press on the canvas, a drag brings it in, and Enter or
 * Space adds one in the middle of the view. The rail's shapes are these;
 * a host passes its own as the rail's `items`.
 */
export function RailItem({
  spec,
  label,
  icon,
  shortcut,
  className,
  ...data
}: RailItemProps): React.JSX.Element {
  const { placing } = usePlace();
  const armed = placing?.shape === spec.shape;
  const handlers = usePlaceHandlers(spec, armed);
  // A read-only editor adds nothing.
  const { readOnly } = useAbilities();
  return (
    <BarButton
      label={label}
      tooltip='beside'
      pressed={armed}
      data-armed={armed ? '' : undefined}
      className={cn('h-9 w-[38px] touch-none', className)}
      icon={icon}
      shortcut={shortcut}
      enabled={!readOnly}
      {...data}
      {...(readOnly ? {} : handlers)}
    />
  );
}

/** One shape in the rail: its preview, pressed while it is armed. */
function RailShape({
  shape,
  size,
  render,
}: {
  shape: ShapeOption;
  size: number;
  render: RenderShape | undefined;
}): React.JSX.Element {
  const { placing } = usePlace();
  const armed = placing?.shape === shape.name;
  return (
    <RailItem
      spec={specOf(shape)}
      label={shape.label}
      shortcut={shape.shortcut}
      data-shape={shape.name}
      icon={
        render?.(shape, { place: 'rail', armed, active: false }) ?? (
          <ShapePreview shape={shape} size={size} />
        )
      }
    />
  );
}

/** The node that is its icon, with a label under it: placed as the shapes
 *  are, drawing the first icon the editor has until another is chosen in
 *  the picker, which the inspector opens for it. */
function RailIconNode(): React.JSX.Element {
  const words = useEditorLabels();
  const icons = useIcons();
  const [shape] = useShapes(ICON_SHAPE);
  const first = icons.sets.find(set => set.names.length > 0)?.names[0];
  const spec = React.useMemo<NodeSpec>(
    () => ({ shape: 'icon', ...(first ? { icon: first } : {}) }),
    [first]
  );
  const glyph = first ? icons.glyph(first) : undefined;
  return (
    <RailItem
      spec={spec}
      label={words.iconNode}
      data-shape='icon'
      icon={
        glyph || !shape ? (
          <IconPicture glyph={glyph} size={20} />
        ) : (
          <ShapePreview shape={shape} size={22} />
        )
      }
    />
  );
}

const ICON_SHAPE: readonly string[] = ['icon'];

/** One tool, pressed while it is the tool in force, with its key in the
 *  tooltip. Pressing a tool that is on gives the pointer back to select.
 *  A tool is off while the editor keeps a person from using it: the
 *  connect tools while connecting is not allowed, the text tool while text
 *  may not be added or edited, or in a sequence diagram or a mind map.
 *  The text tool is also dragged in as the shapes are: a press and a drag
 *  onto the canvas places a text element where it is let go, with its
 *  field open, and a plain click still arms the tool. */
function RailTool({
  name,
  icon,
}: {
  name: string;
  icon: React.ReactNode;
}): React.JSX.Element | null {
  const { tool, setTool, tools } = useTool();
  const { begin } = usePlace();
  const info = tools.find(t => t.name === name);
  if (!info) return null;
  const on = tool === name;
  const drags = name === TEXT_TOOL && info.enabled;
  return (
    <BarButton
      label={info.label}
      tooltip='beside'
      data-tool={name}
      pressed={on}
      className={cn('h-9 w-[38px]', drags && 'touch-none')}
      icon={icon}
      shortcut={info.shortcut}
      enabled={info.enabled}
      {...(drags
        ? {
            onPointerDown(event: React.PointerEvent<HTMLElement>) {
              if (event.button === 0) begin(TEXT_SPEC, event, { field: true });
            },
          }
        : {})}
      onClick={() => setTool(on && name !== 'select' ? 'select' : name)}
    />
  );
}

/** Every shape, grouped, with a search field: the field keeps focus and
 *  the arrow keys move through the shapes it leaves (the combobox
 *  pattern); Enter adds the shape in the middle of the view, a click arms
 *  it, a drag brings it in. */
function MoreShapes({
  render,
}: {
  render: RenderShape | undefined;
}): React.JSX.Element {
  const words = useEditorLabels();
  const all = useShapes();
  const { placing } = usePlace();
  const dir = Direction.useDirection();
  const [open, setOpen] = React.useState(false);
  const [query, setQuery] = React.useState('');
  const [active, setActive] = React.useState(0);
  const id = React.useId();
  const list = React.useRef<HTMLDivElement>(null);

  const shown = React.useMemo(() => {
    const q = fold(query.trim());
    return all.filter(
      s => !q || fold(s.label).includes(q) || fold(s.name).includes(q)
    );
  }, [all, query]);
  const groups = React.useMemo(() => {
    // The engine's categories in this order, then categories a host
    // named for its own shapes, as they come, then the host's shapes
    // with none.
    const by = new Map<string, ShapeOption[]>();
    for (const shape of shown)
      by.set(shape.category, [...(by.get(shape.category) ?? []), shape]);
    const named = (CATEGORY_ORDER as readonly string[]).filter(
      g => g !== 'custom'
    );
    const order = [
      ...named,
      ...[...by.keys()].filter(g => g !== 'custom' && !named.includes(g)),
      'custom',
    ];
    return order.flatMap(g => {
      const shapes = by.get(g);
      return shapes ? [[g, shapes] as const] : [];
    });
  }, [shown]);
  // The shapes in the order the keys move through them.
  const order = groups.flatMap(([, shapes]) => shapes);
  const at = Math.min(active, Math.max(order.length - 1, 0));
  const optionId = (name: string) => `${id}-${name}`;
  const { add } = usePlace();
  const { readOnly } = useAbilities();

  React.useEffect(() => {
    const shape = order[at];
    if (!shape) return;
    list.current
      ?.querySelector(`[id="${optionId(shape.name)}"]`)
      ?.scrollIntoView?.({ block: 'nearest' });
  });

  return (
    <Popover
      open={open && !readOnly}
      onOpenChange={next => {
        setOpen(next);
        if (next) {
          setQuery('');
          setActive(0);
        }
      }}
    >
      <PopoverTrigger asChild>
        <BarButton
          data-action='more-shapes'
          label={words.moreShapes}
          tooltip='beside'
          className='h-9 w-[38px]'
          icon={<MoreIcon />}
          enabled={!readOnly}
        />
      </PopoverTrigger>
      <PopoverContent
        side={dir === 'rtl' ? 'left' : 'right'}
        align='start'
        sideOffset={8}
        aria-label={words.moreShapes}
        className='w-[360px] gap-0 p-0'
      >
        <div className='flex h-11 items-center gap-2.5 border-b border-rule px-3.5 has-[input:focus-visible]:border-hand has-[input:focus-visible]:shadow-[inset_0_-1px_0_var(--lw-hand)]'>
          <SearchIcon size={18} className='text-ink-soft' />
          <input
            type='text'
            role='combobox'
            data-slot='shape-search'
            aria-label={words.searchShapes}
            aria-expanded='true'
            aria-controls={`${id}-list`}
            aria-autocomplete='list'
            aria-activedescendant={
              order[at] ? optionId(order[at].name) : undefined
            }
            placeholder={words.searchShapes}
            autoComplete='off'
            spellCheck={false}
            className='h-full min-w-0 flex-1 bg-transparent text-ui font-medium text-ink outline-none placeholder:text-ink-soft'
            value={query}
            onChange={e => {
              setQuery(e.target.value);
              setActive(0);
            }}
            onKeyDown={e => {
              const last = order.length - 1;
              if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                e.preventDefault();
                if (last < 0) return;
                const step = e.key === 'ArrowDown' ? 1 : -1;
                setActive((at + step + order.length) % order.length);
              } else if (e.key === 'Enter') {
                e.preventDefault();
                // An Enter that ends an input method's composition is not a
                // choice.
                if (e.nativeEvent.isComposing || e.keyCode === 229) return;
                const shape = order[at];
                if (!shape) return;
                setOpen(false);
                add(specOf(shape));
              }
            }}
          />
        </div>
        <div
          ref={list}
          id={`${id}-list`}
          data-slot='shape-list'
          role='listbox'
          aria-label={words.moreShapes}
          className='max-h-[min(420px,60vh)] overflow-y-auto px-1 pb-1.5'
        >
          {groups.map(([group, shapes]) => (
            // biome-ignore lint/a11y/useSemanticElements: a group of options inside a listbox, which a fieldset is not
            <div
              key={group}
              role='group'
              data-slot='shape-group'
              data-group={group}
              aria-labelledby={`${id}-g-${encodeURIComponent(group)}`}
              className='not-first:border-t not-first:border-rule'
            >
              <div
                id={`${id}-g-${encodeURIComponent(group)}`}
                className='px-2.5 pt-2 pb-1 text-meta text-ink-soft'
              >
                {words.shapeCategories[group as ShapeCategoryName] ?? group}
              </div>
              <div className='grid grid-cols-2 gap-px'>
                {shapes.map(shape => (
                  <ShapeOptionRow
                    key={shape.name}
                    id={optionId(shape.name)}
                    shape={shape}
                    active={order[at]?.name === shape.name}
                    armed={placing?.shape === shape.name}
                    render={render}
                    onHover={() => setActive(order.indexOf(shape))}
                    onDone={() => setOpen(false)}
                  />
                ))}
              </div>
            </div>
          ))}
          {order.length === 0 ? (
            <p
              data-slot='shape-empty'
              className='px-2.5 py-5 text-ui text-ink-soft'
            >
              {words.noShapes}
            </p>
          ) : null}
        </div>
        <div role='status' className='sr-only'>
          {query ? words.shapesFound(order.length) : ''}
        </div>
      </PopoverContent>
    </Popover>
  );
}

/** A shape in the popover's list. The field keeps focus and names the
 *  option the keys are on, so options take no focus of their own. */
function ShapeOptionRow({
  id,
  shape,
  active,
  armed,
  render,
  onHover,
  onDone,
}: {
  id: string;
  shape: ShapeOption;
  active: boolean;
  armed: boolean;
  render: RenderShape | undefined;
  onHover(): void;
  onDone(): void;
}): React.JSX.Element {
  const handlers = usePlaceHandlers(specOf(shape), armed);
  const from = React.useRef<{ x: number; y: number } | null>(null);
  return (
    // biome-ignore lint/a11y/useFocusableInteractive: the search field keeps focus and names this option with aria-activedescendant
    // biome-ignore lint/a11y/useKeyWithClickEvents: the field's keys choose options
    <div
      id={id}
      role='option'
      aria-selected={active}
      data-slot='shape-option'
      data-shape={shape.name}
      data-active={active ? '' : undefined}
      data-armed={armed ? '' : undefined}
      className={cn(
        'flex h-10 cursor-default touch-none items-center gap-2.5 rounded-soft px-2.5 text-ui text-ink select-none',
        'aria-selected:bg-hand-wash data-[armed]:text-hand-ink'
      )}
      onPointerMove={event => {
        onHover();
        const start = from.current;
        if (
          start &&
          Math.hypot(event.clientX - start.x, event.clientY - start.y) >
            DRAG_SLOP
        ) {
          from.current = null;
          onDone();
        }
      }}
      onPointerDown={event => {
        if (event.button === 0)
          from.current = { x: event.clientX, y: event.clientY };
        handlers.onPointerDown(event);
      }}
      onPointerUp={() => {
        from.current = null;
      }}
      onClick={event => {
        handlers.onClick(event);
        onDone();
      }}
    >
      {render?.(shape, { place: 'more', armed, active }) ?? (
        <>
          <span className='grid w-7 shrink-0 place-items-center'>
            <ShapePreview shape={shape} size={26} />
          </span>
          <span className='truncate'>{shape.label}</span>
        </>
      )}
    </div>
  );
}

/** What `ToolRail` takes. */
export interface ToolRailProps
  extends Omit<React.ComponentProps<typeof Toolbar>, 'children'> {
  /** The shapes the rail shows, by name, with the width of each preview.
   *  Absent: `RAIL_SHAPES`. */
  shapes?: readonly (readonly [string, number])[];
  /** Whether to offer every shape under "More shapes". Default true. */
  more?: boolean;
  /** Whether to offer the node that is its icon after the shapes. Default
   *  true. */
  iconNode?: boolean;
  /** Drawn at the rail's foot: a toggle of the lists column. */
  end?: React.ReactNode;
  /** What the rail offers to add, in place of the shapes: `RailItem`s of
   *  the host's own. */
  items?: React.ReactNode;
  /** Draws each shape's item in place of its preview (and, in the list
   *  under "More shapes", its name), with whether it is armed. */
  renderShape?: RenderShape;
}

/**
 * The tool rail on the inline-start side: the select tool, the common
 * shapes drawn from their own nodes, the node that is its icon, every
 * other shape in a popover, the
 * connect tools and framing the selection. It is one toolbar: one tab
 * stop, Up and Down moving through it, Home and End to its ends. A press
 * on a shape arms it for the next press on the canvas, a drag brings it
 * in, Enter or Space adds one in the middle of the view, and Escape lets
 * go of an armed shape. The armed shape and the tool in force are shown
 * pressed.
 */
export function ToolRail({
  shapes = RAIL_SHAPES,
  more = true,
  iconNode = true,
  end,
  items,
  renderShape,
  className,
  onKeyDown,
  ...props
}: ToolRailProps): React.JSX.Element {
  const words = useEditorLabels();
  const names = React.useMemo(() => shapes.map(([name]) => name), [shapes]);
  const options = useShapes(names);
  const { placing, cancel } = usePlace();
  const frame = useCommand('frameSelection');
  const sizes = new Map(shapes);
  return (
    <Toolbar
      orientation='vertical'
      data-slot='tool-rail'
      aria-label={words.toolRail}
      className={cn('h-full w-[52px] shrink-0 gap-0.5', className)}
      onKeyDown={event => {
        onKeyDown?.(event);
        if (event.key === 'Escape' && placing) {
          event.preventDefault();
          cancel();
        }
      }}
      {...props}
    >
      <RailTool name='select' icon={<SelectIcon />} />
      <RailTool name='pan' icon={<PanIcon />} />
      <RailTool name='text' icon={<TextIcon />} />
      <ToolbarSeparator />
      {/* biome-ignore lint/a11y/useSemanticElements: buttons grouped in a toolbar */}
      <div
        role='group'
        data-slot='tool-rail-shapes'
        aria-label={words.groupShapes}
        className='flex flex-col items-center gap-0.5'
      >
        {items ?? (
          <>
            {options.map(shape => (
              <RailShape
                key={shape.name}
                shape={shape}
                size={sizes.get(shape.name) ?? 24}
                render={renderShape}
              />
            ))}
            {iconNode ? <RailIconNode /> : null}
            {more ? <MoreShapes render={renderShape} /> : null}
          </>
        )}
      </div>
      <ToolbarSeparator />
      <RailTool name='connect' icon={<ConnectorIcon />} />
      <RailTool name='connectMany' icon={<ConnectManyIcon />} />
      <BarButton
        label={frame.label}
        tooltip='beside'
        data-command='frameSelection'
        className='h-9 w-[38px]'
        icon={<FrameIcon />}
        shortcut={frame.shortcut}
        enabled={frame.enabled}
        onClick={() => frame.run()}
      />
      {end ? (
        <div data-slot='tool-rail-end' className='mt-auto flex flex-col'>
          {end}
        </div>
      ) : null}
    </Toolbar>
  );
}
