'use client';

import {
  type NodeSpec,
  type ShapeOption,
  TEXT_TOOL,
  useAbilities,
  useCommand,
  useDiagramStore,
  useDoc,
  useEditorSession,
  useIcons,
  useKindNodes,
  usePlace,
  useShapes,
  useTool,
} from '@drawsmith/react/edit';
import { Direction } from 'radix-ui';
import * as React from 'react';
import { createPortal } from 'react-dom';
import { BarButton, type BarButtonProps } from '@/components/editor/bar-button';
import { useFocusAfterAction } from '@/components/editor/focus-back';
import { IconPicture } from '@/components/editor/icon-picker';
import {
  type ShapeCategoryName,
  useEditorLabels,
} from '@/components/editor/labels';
import { ShapePreview } from '@/components/editor/shape-preview';
import {
  type ApplyTemplate,
  type DrawnWith,
  type EditorTemplate,
  isEmptyDoc,
  TemplatePicture,
  useApplyTemplate,
  useDrawnWith,
} from '@/components/editor/template-dialog';
import { ConnectManyIcon } from '@/components/icons/connect-many';
import { ConnectorIcon } from '@/components/icons/connector';
import { FrameIcon } from '@/components/icons/frame';
import { MoreIcon } from '@/components/icons/more';
import { PanIcon } from '@/components/icons/pan';
import { SearchIcon } from '@/components/icons/search';
import { SelectIcon } from '@/components/icons/select';
import { TemplateIcon } from '@/components/icons/template';
import { TextIcon } from '@/components/icons/text';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
import { usePortalContainer } from '@/components/ui/portal-container';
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

/** The nodes a kind of the app's own offers (`Kind.nodes`), first, before
 *  the shapes, while the document or the unit the selection lies in is
 *  of the kind, since those are what is added there most: each placed as
 *  the shapes are, under the kind's word for it. */
function KindNodeItems(): React.JSX.Element | null {
  const nodes = useKindNodes();
  const icons = useIcons();
  const key = nodes.map(n => n.spec.shape).join('\n');
  // The names are kept by their text, so a new list of the same names is
  // the same list.
  const names = React.useMemo(() => (key ? key.split('\n') : []), [key]);
  const shapes = useShapes(names);
  if (nodes.length === 0) return null;
  return (
    <>
      {nodes.map(node => {
        const shape = shapes.find(s => s.name === node.spec.shape);
        // The kind's icon for the node when a set draws it, else its shape.
        const glyph = node.icon ? icons.glyph(node.icon) : undefined;
        return (
          <RailItem
            key={node.type}
            spec={node.spec}
            label={node.label}
            data-shape={node.spec.shape}
            data-kind-node={node.type}
            {...(glyph ? { 'data-icon': node.icon } : {})}
            icon={
              glyph ? (
                <IconPicture glyph={glyph} size={20} />
              ) : shape ? (
                <ShapePreview shape={shape} size={24} />
              ) : null
            }
          />
        );
      })}
    </>
  );
}

const NO_TEMPLATES: readonly EditorTemplate[] = [];

/** One tool, pressed while it is the tool in force, with its key in the
 *  tooltip. Pressing a tool that is on gives the pointer back to select.
 *  A tool is off while the editor keeps a person from using it: the
 *  connect tools while connecting is not allowed, and the text tool while
 *  text may not be added or edited. Where a tool is used decides what it
 *  makes there: inside a mind map a topic, beside it a free element.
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

/** What the keys move through under "More shapes": the shapes, then the
 *  templates, then the row that opens the template dialog. */
type MoreEntry =
  | {
      readonly kind: 'shape';
      readonly key: string;
      readonly shape: ShapeOption;
    }
  | {
      readonly kind: 'template';
      readonly key: string;
      readonly template: EditorTemplate;
      /** Its place among the templates given. */
      readonly index: number;
    }
  | { readonly kind: 'all'; readonly key: string };

/** Every shape, grouped, with a search field, and after the shapes the
 *  templates the editor was given: the field keeps focus and the arrow
 *  keys move through what it leaves (the combobox pattern); Enter adds the
 *  shape in the middle of the view or the template beside the diagram, a
 *  click arms a shape and adds a template, a drag brings either in. */
function MoreShapes({
  render,
  templates,
  onTemplates,
}: {
  render: RenderShape | undefined;
  templates: readonly EditorTemplate[];
  onTemplates: (() => void) | undefined;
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
  const { doc } = useDoc();
  const using = useDrawnWith();
  const apply = useApplyTemplate();
  const dragging = useTemplateDrag(apply, () => setOpen(false));
  const focus = useFocusAfterAction();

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
  // Read while the panel is open: an empty canvas takes a template as its
  // diagram, and any other has it added beside.
  const empty = isEmptyDoc(doc);
  const foundTemplates = React.useMemo(() => {
    const q = fold(query.trim());
    return templates.flatMap((template, index) => {
      if (q && !fold(template.name).includes(q)) return [];
      return [
        { kind: 'template' as const, key: `t-${index}`, template, index },
      ];
    });
  }, [templates, query]);
  // The keys move through the shapes, then the templates and the row
  // that opens them all, which goes with the templates a search leaves.
  const order: readonly MoreEntry[] = [
    ...groups.flatMap(([, shapes]) =>
      shapes.map(shape => ({
        kind: 'shape' as const,
        key: `s-${shape.name}`,
        shape,
      }))
    ),
    ...foundTemplates,
    ...(foundTemplates.length > 0 && onTemplates
      ? [{ kind: 'all' as const, key: 'all' }]
      : []),
  ];
  const at = Math.min(active, Math.max(order.length - 1, 0));
  const optionId = (key: string) => `${id}-${key}`;
  const { add } = usePlace();
  const { readOnly } = useAbilities();
  const shapeCount = shown.length;
  const activeEntry = order[at];

  React.useEffect(() => {
    const entry = order[at];
    if (!entry) return;
    list.current
      ?.querySelector(`[id="${optionId(entry.key)}"]`)
      ?.scrollIntoView?.({ block: 'nearest' });
  });

  /** What choosing an entry does: a shape is added in the middle of the
   *  view, a template beside the diagram, the last row opens the
   *  template dialog. */
  const choose = (entry: MoreEntry | undefined) => {
    if (!entry) return;
    // What was added is selected on the canvas, where the keys reach it.
    if (entry.kind !== 'all') focus.acted();
    setOpen(false);
    if (entry.kind === 'shape') add(specOf(entry.shape));
    else if (entry.kind === 'all') onTemplates?.();
    else void apply(entry.template, empty ? 'replace' : 'beside');
  };
  const hasTemplates = templates.length > 0;

  return (
    <>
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
          onCloseAutoFocus={focus.onCloseAutoFocus}
        >
          <div className='flex h-11 items-center gap-2.5 border-b border-rule px-3.5 has-[input:focus-visible]:border-hand has-[input:focus-visible]:shadow-[inset_0_-1px_0_var(--lw-hand)]'>
            <SearchIcon size={18} className='text-ink-soft' />
            <input
              type='text'
              role='combobox'
              data-slot='shape-search'
              aria-label={
                hasTemplates
                  ? words.searchShapesAndTemplates
                  : words.searchShapes
              }
              aria-expanded='true'
              aria-controls={`${id}-list`}
              aria-autocomplete='list'
              aria-activedescendant={
                activeEntry ? optionId(activeEntry.key) : undefined
              }
              placeholder={
                hasTemplates
                  ? words.searchShapesAndTemplates
                  : words.searchShapes
              }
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
                  // An Enter that ends an input method's composition is not
                  // a choice.
                  if (e.nativeEvent.isComposing || e.keyCode === 229) return;
                  choose(order[at]);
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
                      id={optionId(`s-${shape.name}`)}
                      shape={shape}
                      active={
                        activeEntry?.kind === 'shape' &&
                        activeEntry.shape.name === shape.name
                      }
                      armed={placing?.shape === shape.name}
                      render={render}
                      onHover={() =>
                        setActive(
                          order.findIndex(e => e.key === `s-${shape.name}`)
                        )
                      }
                      onDone={() => {
                        focus.acted();
                        setOpen(false);
                      }}
                    />
                  ))}
                </div>
              </div>
            ))}
            {foundTemplates.length > 0 ? (
              // biome-ignore lint/a11y/useSemanticElements: a group of options inside a listbox, which a fieldset is not
              <div
                role='group'
                data-slot='template-group'
                aria-labelledby={`${id}-templates`}
                className='not-first:border-t not-first:border-rule'
              >
                <div
                  id={`${id}-templates`}
                  className='px-2.5 pt-2 pb-1 text-meta text-ink-soft'
                >
                  {words.templatesList}
                </div>
                <div className='grid grid-cols-2 gap-1 px-1'>
                  {foundTemplates.map(entry => (
                    <TemplateOption
                      key={entry.key}
                      id={optionId(entry.key)}
                      entry={entry}
                      using={using}
                      active={activeEntry?.key === entry.key}
                      onHover={() =>
                        setActive(order.findIndex(e => e.key === entry.key))
                      }
                      onChoose={() => choose(entry)}
                      onPress={event =>
                        dragging.press(entry.template, entry.index, event)
                      }
                    />
                  ))}
                </div>
                {onTemplates ? (
                  // biome-ignore lint/a11y/useFocusableInteractive: the search field keeps focus and names this option with aria-activedescendant
                  // biome-ignore lint/a11y/useKeyWithClickEvents: the field's keys choose options
                  <div
                    id={optionId('all')}
                    role='option'
                    aria-selected={activeEntry?.kind === 'all'}
                    aria-haspopup='dialog'
                    data-slot='all-templates'
                    data-active={activeEntry?.kind === 'all' ? '' : undefined}
                    className='mx-0 flex h-10 cursor-default items-center gap-2.5 rounded-soft px-2.5 text-ui text-ink select-none aria-selected:bg-hand-wash'
                    onPointerMove={() =>
                      setActive(order.findIndex(e => e.kind === 'all'))
                    }
                    onClick={() => choose({ kind: 'all', key: 'all' })}
                  >
                    <span className='grid w-7 shrink-0 place-items-center text-ink-soft'>
                      <TemplateIcon size={18} />
                    </span>
                    <span className='truncate'>{words.allTemplates}</span>
                  </div>
                ) : null}
              </div>
            ) : null}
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
            {query
              ? hasTemplates
                ? `${words.shapesFound(shapeCount)}${dir === 'rtl' ? '، ' : ', '}${words.templatesFound(foundTemplates.length)}`
                : words.shapesFound(shapeCount)
              : ''}
          </div>
        </PopoverContent>
      </Popover>
      {dragging.ghost}
    </>
  );
}

/** A template under "More shapes": its picture with its name under it.
 *  One that cannot go beside the diagram is shown turned off, with the
 *  reason as its description, and choosing it does nothing. */
function TemplateOption({
  id,
  entry,
  using,
  active,
  onHover,
  onChoose,
  onPress,
}: {
  id: string;
  entry: Extract<MoreEntry, { kind: 'template' }>;
  using: DrawnWith;
  active: boolean;
  onHover(): void;
  onChoose(): void;
  onPress(event: React.PointerEvent<HTMLElement>): void;
}): React.JSX.Element {
  const { template, index } = entry;
  return (
    // biome-ignore lint/a11y/useFocusableInteractive: the search field keeps focus and names this option with aria-activedescendant
    // biome-ignore lint/a11y/useKeyWithClickEvents: the field's keys choose options
    <div
      id={id}
      role='option'
      aria-selected={active}
      data-slot='template-option'
      data-id={template.id}
      data-active={active ? '' : undefined}
      className={cn(
        'grid min-w-0 cursor-default touch-none content-start gap-1 rounded-soft p-1.5 text-ui text-ink select-none',
        'aria-selected:bg-hand-wash'
      )}
      onPointerMove={onHover}
      onPointerDown={event => {
        if (event.button === 0) onPress(event);
      }}
      onClick={onChoose}
    >
      <TemplatePicture
        template={template}
        index={index}
        using={using}
        className='h-[72px] p-1.5'
      />
      <span data-slot='template-option-name' className='truncate px-0.5'>
        {template.name}
      </span>
    </div>
  );
}

/**
 * Dragging a template from "More shapes" onto the canvas: past a few
 * pixels the panel closes and a small picture follows the pointer; let go
 * over the canvas, the template is added with its top left there (as the
 * diagram, on an empty canvas), and anywhere else, or after Escape,
 * nothing happens. `ghost` is the picture to draw while it is dragged.
 */
function useTemplateDrag(
  apply: ApplyTemplate,
  close: () => void
): {
  press(
    template: EditorTemplate,
    index: number,
    event: React.PointerEvent<HTMLElement>
  ): void;
  ghost: React.ReactNode;
} {
  const session = useEditorSession();
  const store = useDiagramStore();
  const using = useDrawnWith();
  const container = usePortalContainer();
  const [ghost, setGhost] = React.useState<{
    template: EditorTemplate;
    index: number;
    x: number;
    y: number;
  } | null>(null);
  const stop = React.useRef<(() => void) | null>(null);
  React.useEffect(() => () => stop.current?.(), []);

  const press = (
    template: EditorTemplate,
    index: number,
    event: React.PointerEvent<HTMLElement>
  ) => {
    stop.current?.();
    const from = { x: event.clientX, y: event.clientY };
    let moved = false;
    const off = new AbortController();
    const end = () => {
      off.abort();
      stop.current = null;
      setGhost(null);
    };
    stop.current = end;
    const over = (x: number, y: number): boolean => {
      if (!session) return false;
      const view = session.viewport;
      const r = view.visibleRect();
      const a = view.toClient(r.x, r.y);
      const b = view.toClient(r.x + r.w, r.y + r.h);
      return (
        x >= Math.min(a.x, b.x) &&
        x <= Math.max(a.x, b.x) &&
        y >= Math.min(a.y, b.y) &&
        y <= Math.max(a.y, b.y)
      );
    };
    const options = { signal: off.signal, capture: true };
    window.addEventListener(
      'pointermove',
      e => {
        if (e.pointerId !== event.pointerId) return;
        if (
          !moved &&
          Math.hypot(e.clientX - from.x, e.clientY - from.y) <= DRAG_SLOP
        )
          return;
        if (!moved) {
          moved = true;
          close();
        }
        setGhost({ template, index, x: e.clientX, y: e.clientY });
      },
      options
    );
    window.addEventListener(
      'pointerup',
      e => {
        if (e.pointerId !== event.pointerId) return;
        const dropped = moved && over(e.clientX, e.clientY);
        end();
        if (!dropped || !session) return;
        const at = session.viewport.toCanvas(e.clientX, e.clientY);
        const empty = isEmptyDoc(store.getState().doc);
        session.focus();
        void apply(template, empty ? 'replace' : 'beside', empty ? {} : { at });
      },
      options
    );
    window.addEventListener(
      'pointercancel',
      e => {
        if (e.pointerId === event.pointerId) end();
      },
      options
    );
    window.addEventListener(
      'keydown',
      e => {
        if (e.key !== 'Escape' || !moved) return;
        e.preventDefault();
        e.stopPropagation();
        end();
      },
      options
    );
  };

  const shown = ghost ? (
    <div
      aria-hidden='true'
      data-slot='template-ghost'
      className='pointer-events-none fixed z-50 w-[132px] rounded-soft border border-hand bg-ground-raised p-1 opacity-90 shadow-sm'
      style={{ left: ghost.x, top: ghost.y }}
    >
      <TemplatePicture
        template={ghost.template}
        index={ghost.index}
        using={using}
        className='h-[76px] border-0 p-1'
      />
    </div>
  ) : null;
  return {
    press,
    ghost: shown && container ? createPortal(shown, container) : shown,
  };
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
  const { begin, arm, add, cancel } = usePlace();
  // A press is watched until it moves far enough to be a drag, and the
  // drag in starts only then: the panel lies over the canvas, and a press
  // let go where it began is a click, which arms the shape and is never
  // also a drop.
  const watching = React.useRef<AbortController | null>(null);
  const armedAtPress = React.useRef(false);
  React.useEffect(() => () => watching.current?.abort(), []);
  const watch = (down: PointerEvent) => {
    watching.current?.abort();
    const off = new AbortController();
    watching.current = off;
    const options = { signal: off.signal, capture: true };
    const mine = (e: PointerEvent) => e.pointerId === down.pointerId;
    window.addEventListener(
      'pointermove',
      e => {
        if (
          !mine(e) ||
          Math.hypot(e.clientX - down.clientX, e.clientY - down.clientY) <=
            DRAG_SLOP
        )
          return;
        off.abort();
        begin(specOf(shape), down);
        onDone();
      },
      options
    );
    for (const type of ['pointerup', 'pointercancel'] as const)
      window.addEventListener(
        type,
        e => {
          if (mine(e)) off.abort();
        },
        options
      );
  };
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
      onPointerMove={onHover}
      onPointerDown={event => {
        if (event.button !== 0) return;
        armedAtPress.current = armed;
        watch(event.nativeEvent);
      }}
      onClick={event => {
        // A click with no pointer behind it is Enter or Space.
        if (event.detail === 0) add(specOf(shape));
        else if (armedAtPress.current) cancel();
        else arm(specOf(shape));
        armedAtPress.current = false;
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
  /** The templates offered under "More shapes" after the shapes, each
   *  added beside the diagram when chosen, or where it is dropped. Absent
   *  or empty: none. */
  templates?: readonly EditorTemplate[];
  /** Opens the template dialog, from the row that ends the templates under
   *  "More shapes". Absent: no such row. */
  onTemplates?(): void;
}

/**
 * The tool rail on the inline-start side: the select tool, the common
 * shapes drawn from their own nodes, the node that is its icon, every
 * other shape in a popover (with the templates given after them), the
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
  templates = NO_TEMPLATES,
  onTemplates,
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
      {/* The tools scroll when the rail is taller than the screen, as on
          a phone, so every one stays in reach; the end stays in sight. */}
      <div
        data-slot='tool-rail-tools'
        className='flex min-h-0 w-full flex-1 flex-col items-center gap-0.5 overflow-y-auto overscroll-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden'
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
              <KindNodeItems />
              {options.map(shape => (
                <RailShape
                  key={shape.name}
                  shape={shape}
                  size={sizes.get(shape.name) ?? 24}
                  render={renderShape}
                />
              ))}
              {iconNode ? <RailIconNode /> : null}
              {more ? (
                <MoreShapes
                  render={renderShape}
                  templates={templates}
                  onTemplates={onTemplates}
                />
              ) : null}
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
      </div>
      {end ? (
        <div
          data-slot='tool-rail-end'
          className='mt-auto flex shrink-0 flex-col pt-0.5'
        >
          {end}
        </div>
      ) : null}
    </Toolbar>
  );
}
