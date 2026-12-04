'use client';

// The inspector's sections for one element: its heading, its label or
// name, its shape with the corner radius and icon, its place and size,
// how far a node is turned, and where a line's middle label sits.

import type {
  Color,
  DiagramGroup,
  DiagramNode,
  IconPlace,
  Id,
} from '@drawsmith/core';
import {
  type Box,
  editingOf,
  lookup,
  moveBy,
  patch,
  relabel,
  renameGroup,
  resize,
  type StylePatch,
  sequenceSnap,
  setLabelAt,
  styleReach,
} from '@drawsmith/core/edit';
import {
  lockedBy,
  stackOf,
  type TurnRefusal,
  turnRefusal,
} from '@drawsmith/core/svg';
import {
  MIXED,
  type Mixed,
  regionWords,
  useAbilities,
  useBoxes,
  useDiagramStore,
  useEdge,
  useEditorSession,
  useGroup,
  useIcons,
  useLabels,
  useNode,
  useRunCommand,
  useShapes,
  useStyle,
  useStyleDefaults,
  useUndoStep,
} from '@drawsmith/react/edit';
import { Direction } from 'radix-ui';
import * as React from 'react';
import {
  type ColorPickerProps,
  ColourField,
} from '@/components/editor/colour-field';
import {
  FIELD_LABEL,
  InspectorSection,
  NumberField,
  TextField,
  useRead,
} from '@/components/editor/fields';
import {
  IconPicker,
  IconPicture,
  KeepColours,
  useKeptColours,
} from '@/components/editor/icon-picker';
import {
  Allowed,
  nameOf,
  shown,
  useDraws,
  useRun,
  useSetStyle,
} from '@/components/editor/inspector-parts';
import { useEditorLabels } from '@/components/editor/labels';
import { ShapePreview } from '@/components/editor/shape-preview';
import { AlignTopIcon } from '@/components/icons/align-top';
import { ChevronDownIcon } from '@/components/icons/chevron-down';
import { MoreIcon } from '@/components/icons/more';
import { TextLeftIcon } from '@/components/icons/text-left';
import { TextRightIcon } from '@/components/icons/text-right';
import { TurnLeftIcon } from '@/components/icons/turn-left';
import { TurnRightIcon } from '@/components/icons/turn-right';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  Popover,
  PopoverAnchor,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { cn } from '@/lib/utils';

/** The shapes the shape picker offers as segments; every other shape is
 *  in the menu after them. */
export const PICKER_SHAPES: readonly (readonly [string, number])[] = [
  ['rect', 26],
  ['round', 26],
  ['stadium', 26],
  ['diamond', 22],
];

/** The heading: what is selected (its kind, and a node's shape) over its
 *  name, or how many are selected, or the diagram. */
export function Heading({ ids }: { ids: readonly Id[] }): React.JSX.Element {
  const words = useEditorLabels();
  const labels = useLabels();
  const one = ids.length === 1 ? (ids[0] as Id) : '';
  // One id, read as each kind: only the hook of its own kind finds it.
  const node = useNode(one);
  const edge = useEdge(one);
  const group = useGroup(one);
  // An edge with no name or label is named by its ends, as the layers
  // name it.
  const from = useNode(edge?.from ?? '');
  const to = useNode(edge?.to ?? '');
  let line = labels.selection({ nodes: 0, edges: 0, groups: 0, frames: 0 });
  let title = words.diagram;
  if (node) {
    line = words.kindLine('node', labels.shape(node.shape ?? 'rect'));
    title = nameOf(node) || node.id;
  } else if (edge) {
    line = words.kindLine('edge');
    title =
      nameOf(edge) ||
      labels.lineName(nameOf(from) || edge.from, nameOf(to) || edge.to);
  } else if (group?.layout && group.layout.name !== 'stack') {
    // A region is called by what it is: "Mind map", or its own name.
    line = words.kindLine('region');
    title = regionWords(group, labels);
  } else if (group) {
    line = words.kindLine(group.frame === false ? 'group' : 'frame');
    title = nameOf(group) || group.id;
  } else if (ids.length > 1) {
    line = words.severalKinds;
    title = words.selectedCount(ids.length);
  }
  return (
    <header
      data-slot='inspector-heading'
      className='border-b border-rule px-3.5 pt-3.5 pb-2.5'
    >
      <p className='text-meta text-ink-soft'>{line}</p>
      <h2
        data-slot='inspector-title'
        className='mt-0.5 truncate text-[1.1875rem] leading-[1.3] font-[650] text-ink'
      >
        {title}
      </h2>
    </header>
  );
}

/** The label of one node or edge, the title of a frame (drawn on it), or
 *  the name of a group that is not drawn (shown only in lists): each with
 *  its own word, so naming a group never draws a title. */
export function LabelField({ id }: { id: Id }): React.JSX.Element | null {
  const words = useEditorLabels();
  const run = useRun();
  const { editText } = useAbilities();
  // A locked element's words stay as they are, here as on the canvas.
  const locked = useRead(s => lockedBy(s.doc, id) !== undefined);
  const kind = useRead(s => {
    const found = lookup(s.doc, id);
    if (found?.kind !== 'group') return found?.kind;
    return found.el.frame === false ? 'group' : 'frame';
  });
  const label = useRead(s => {
    const el = lookup(s.doc, id)?.el;
    return kind === 'group' ? (el?.name ?? '') : (el?.label ?? '');
  });
  if (!kind) return null;
  if (kind === 'group')
    return (
      <Allowed on={!locked}>
        <TextField
          data-field='name'
          label={words.groupName}
          value={label}
          onCommit={text =>
            run(patch, { id, set: { name: text.trim() || null } })
          }
        />
      </Allowed>
    );
  return (
    <Allowed on={editText && !locked}>
      <TextField
        data-field='label'
        label={kind === 'frame' ? words.frameTitle : words.label}
        value={label}
        multiline={kind === 'node'}
        onCommit={text =>
          kind === 'frame'
            ? run(renameGroup, { id, label: text })
            : run(relabel, { id, label: text })
        }
      />
    </Allowed>
  );
}

/** The shape of the selected nodes: the common ones as segments drawn
 *  from their own nodes, every other one in a menu after them. */
export function ShapePicker(): React.JSX.Element | null {
  const words = useEditorLabels();
  const labels = useLabels();
  const { values } = useStyle();
  const set = useSetStyle();
  const all = useShapes();
  const names = React.useMemo(() => PICKER_SHAPES.map(([n]) => n), []);
  const common = useShapes(names);
  const sizes = new Map(PICKER_SHAPES);
  const labelId = `shape-${React.useId()}`;
  if (!('shape' in values)) return null;
  const value = values.shape === null ? 'rect' : values.shape;
  const current = value === MIXED || value === undefined ? undefined : value;
  const other =
    current !== undefined && !names.includes(current)
      ? all.find(s => s.name === current)
      : undefined;
  const choose = (name: string) => {
    if (name && name !== current) set({ shape: name as StylePatch['shape'] });
  };
  return (
    <div className='grid gap-1'>
      <span id={labelId} className='text-meta leading-snug text-ink-soft'>
        {words.shape}
      </span>
      <div className='flex'>
        <ToggleGroup
          type='single'
          aria-labelledby={labelId}
          data-slot='shape-picker'
          value={
            current !== undefined && names.includes(current) ? current : ''
          }
          onValueChange={choose}
          className='flex-1 rounded-e-none'
        >
          {common.map(shape => (
            <ToggleGroupItem
              key={shape.name}
              value={shape.name}
              aria-label={shape.label}
              title={shape.label}
              data-shape={shape.name}
              className='h-[30px] px-0 last:rounded-e-none'
            >
              <ShapePreview shape={shape} size={sizes.get(shape.name) ?? 24} />
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type='button'
              data-action='other-shapes'
              aria-label={
                other
                  ? `${words.otherShapes}: ${other.label}`
                  : words.otherShapes
              }
              title={words.otherShapes}
              aria-pressed={other !== undefined}
              className={cn(
                'grid h-8 w-10 shrink-0 cursor-pointer place-items-center rounded-e-soft border border-s-0 border-rule-strong bg-ground-raised text-ink',
                'outline-none hover:text-hand-ink focus-visible:z-10 focus-visible:focus-ring',
                'aria-pressed:bg-ink aria-pressed:text-ground aria-pressed:hover:text-ground'
              )}
            >
              {other ? (
                <ShapePreview shape={other} size={22} />
              ) : (
                <MoreIcon size={18} />
              )}
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent
            align='end'
            aria-label={words.otherShapes}
            className='max-h-[min(420px,60vh)] w-60'
          >
            <DropdownMenuRadioGroup
              value={current ?? ''}
              onValueChange={choose}
            >
              {all.map(shape => (
                <DropdownMenuRadioItem
                  key={shape.name}
                  value={shape.name}
                  data-shape={shape.name}
                >
                  <span className='grid w-7 place-items-center text-ink'>
                    <ShapePreview
                      shape={shape}
                      size={22}
                      className='size-auto text-ink'
                    />
                  </span>
                  {shape.label}
                </DropdownMenuRadioItem>
              ))}
            </DropdownMenuRadioGroup>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      {value === MIXED ? (
        <span className='text-meta text-ink-soft'>{words.mixed}</span>
      ) : null}
      {current && !all.some(s => s.name === current) ? (
        <span className='text-meta text-ink-soft'>{labels.shape(current)}</span>
      ) : null}
    </div>
  );
}

/** The corner radius, when every selected shape draws one. */
export function RadiusField(): React.JSX.Element | null {
  const words = useEditorLabels();
  const { values } = useStyle();
  const defaults = useStyleDefaults();
  const set = useSetStyle();
  const rounded = useDraws().radius;
  if (!('radius' in values) || !rounded) return null;
  return (
    <NumberField
      data-field='radius'
      label={words.cornerRadius}
      value={values.radius ?? null}
      placeholder={shown(defaults.radius) ?? words.byDefault}
      min={0}
      max={200}
      clearable
      onCommit={(radius, more) => set({ radius }, more)}
    />
  );
}

/** The steps that have opened the picker, so each opens it once. */
const OPENED = new WeakSet<object>();

/**
 * Whether the icon picker is open, and a way to open and close it. A
 * person who adds a node that is its icon (shape `icon`) wants to choose
 * the icon next, so the picker opens once for each such node, when the
 * field for it is in the page.
 */
function useIconPickerOpen(): [boolean, (open: boolean) => void] {
  const store = useDiagramStore();
  const [open, setOpen] = React.useState(false);
  const step = useRead(s => s.history.undo[0]);
  React.useEffect(() => {
    if (step?.name.command !== 'addNode' || OPENED.has(step)) return;
    const { doc, selection } = store.getState();
    const node =
      selection.length === 1
        ? doc.nodes.find(n => n.id === selection[0])
        : undefined;
    if (node?.shape !== 'icon') return;
    OPENED.add(step);
    setOpen(true);
  }, [step, store]);
  return [open, setOpen];
}

/**
 * The selected nodes' icon as one row: its name at the start, and at the
 * end a button showing the icon with its name ("None" for no icon,
 * "Custom" for one the document carries). The button opens the icon
 * picker beside the row.
 */
export function IconField({
  colorPicker,
}: {
  colorPicker?: React.ComponentType<ColorPickerProps> | undefined;
} = {}): React.JSX.Element | null {
  const words = useEditorLabels();
  const icons = useIcons();
  const { values } = useStyle();
  const id = React.useId();
  const [open, setOpen] = useIconPickerOpen();
  const held = useRead(s => s.doc.icons);
  // The popover opens beside the row, over the canvas next to the panel.
  const rtl = Direction.useDirection() === 'rtl';
  // Only where every selected shape draws an icon with its label.
  const draws = useDraws().icon;
  if (!('icon' in values) || !draws) return null;
  const value = values.icon;
  const name = typeof value === 'string' ? value : undefined;
  const custom = name?.startsWith('doc:') === true;
  const kept = custom
    ? held?.find(icon => `doc:${icon.id}` === name)
    : undefined;
  const named =
    value === MIXED
      ? words.mixed
      : name === undefined
        ? words.noIcon
        : custom
          ? words.iconPicker.custom
          : name;
  return (
    <>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverAnchor asChild>
          <div
            data-slot='inspector-field'
            data-field='icon'
            data-mixed={value === MIXED ? '' : undefined}
            className='flex min-h-8 items-center justify-between gap-2'
          >
            <span id={`${id}-label`} className={FIELD_LABEL}>
              {words.icon}
            </span>
            <PopoverTrigger asChild>
              <button
                type='button'
                data-slot='icon-trigger'
                aria-labelledby={`${id}-label ${id}-name`}
                className={cn(
                  'flex h-8 max-w-[62%] min-w-0 cursor-pointer items-center gap-2 rounded-soft border border-transparent ps-1.5 pe-1 text-meta text-ink',
                  'transition-[border-color,background-color] duration-(--lw-duration-state) ease-calm',
                  'outline-none hover:border-rule-strong hover:bg-ground-raised focus-visible:focus-ring',
                  'data-[state=open]:border-rule-strong data-[state=open]:bg-ground-raised'
                )}
              >
                {name !== undefined ? (
                  <IconPicture
                    glyph={kept ?? icons.glyph(name)}
                    size={16}
                    colors={kept?.colors}
                  />
                ) : null}
                <span
                  id={`${id}-name`}
                  data-slot='icon-field-name'
                  dir={name !== undefined && !custom ? 'ltr' : undefined}
                  className={cn(
                    'truncate',
                    name !== undefined ? 'font-medium' : 'text-ink-soft'
                  )}
                >
                  {named}
                </span>
                <ChevronDownIcon size={14} className='text-ink-soft' />
              </button>
            </PopoverTrigger>
            <PopoverContent
              side={rtl ? 'right' : 'left'}
              align='start'
              sideOffset={22}
              aria-label={words.icon}
              data-icon-field=''
              className='w-[288px] gap-3 p-3'
            >
              <IconPicker />
            </PopoverContent>
          </div>
        </PopoverAnchor>
      </Popover>
      {value !== null && value !== undefined ? (
        <IconSettings colorPicker={colorPicker} />
      ) : null}
    </>
  );
}

const PLACE_ICONS = {
  before: TextLeftIcon,
  above: AlignTopIcon,
  after: TextRightIcon,
} as const;

/**
 * How the selected nodes' icon is drawn, shown while they have one: its
 * size, its colour (the node's own unless one is chosen, and for an icon
 * the document carries the switch that keeps the colours of its SVG), and
 * where it stands by the label. A node that is its icon has its label
 * under it, so it is offered no place.
 */
function IconSettings({
  colorPicker,
}: {
  colorPicker: React.ComponentType<ColorPickerProps> | undefined;
}): React.JSX.Element {
  const words = useEditorLabels();
  const { values } = useStyle();
  const defaults = useStyleDefaults();
  const set = useSetStyle();
  const colours = useKeptColours();
  const id = `icon-place-${React.useId()}`;
  // A node that is its icon draws it at a size of its own, with the label
  // under it.
  const whole = useRead(s =>
    styleReach(s.doc, s.selection).some(
      n => (lookup(s.doc, n)?.el as DiagramNode | undefined)?.shape === 'icon'
    )
  );
  const place = values.iconPlace === MIXED ? '' : (values.iconPlace ?? 'above');
  return (
    <div data-slot='icon-settings' className='grid gap-2.5'>
      <NumberField
        data-field='iconSize'
        label={words.iconSize}
        value={values.iconSize ?? null}
        placeholder={
          whole
            ? words.byDefault
            : (shown(defaults.iconSize) ?? words.byDefault)
        }
        min={8}
        max={400}
        clearable
        onCommit={(iconSize, more) => set({ iconSize }, more)}
      />
      {colours.kept ? (
        <KeepColours
          checked={colours.keeps}
          onToggle={colours.toggle}
          data-field='iconColors'
        />
      ) : null}
      {colours.keeps ? null : (
        <ColourField
          field='iconColor'
          label={words.iconColour}
          value={(values.iconColor ?? null) as Color | null | Mixed}
          colorPicker={colorPicker}
          onChange={(iconColor, more) => set({ iconColor }, more)}
        />
      )}
      {whole ? null : (
        <div
          data-slot='inspector-field'
          data-field='iconPlace'
          data-mixed={values.iconPlace === MIXED ? '' : undefined}
          className='grid gap-1'
        >
          <span id={id} className={FIELD_LABEL}>
            {words.iconPlace}
          </span>
          <ToggleGroup
            type='single'
            aria-labelledby={id}
            value={place}
            onValueChange={next => {
              if (next)
                set({
                  iconPlace: next === 'above' ? null : (next as IconPlace),
                });
            }}
            className='w-full'
          >
            {(['before', 'above', 'after'] as const).map(p => {
              const Icon = PLACE_ICONS[p];
              return (
                <ToggleGroupItem
                  key={p}
                  value={p}
                  data-value={p}
                  aria-label={words.iconPlaces[p]}
                  title={words.iconPlaces[p]}
                  className='h-[30px] px-0'
                >
                  <Icon size={18} className='rtl:-scale-x-100' />
                </ToggleGroupItem>
              );
            })}
          </ToggleGroup>
        </div>
      )}
    </div>
  );
}

const PLACE = ['x', 'y', 'w', 'h'] as const;

/** Where one node or frame is and how big: the document's own numbers
 *  where it has them, else where the canvas drew it. Not shown for a
 *  member of a stack or a stack itself, which the stack places, nor in a
 *  diagram whose layout sets every place (`editingOf(doc, id).byPosition`
 *  false: a mind map, a sequence diagram). */
export function PlaceSection({ id }: { id: Id }): React.JSX.Element | null {
  const words = useEditorLabels();
  const run = useRun();
  const can = useAbilities();
  // The box before turning, which a node's place and size are.
  const ids = React.useMemo(() => [id], [id]);
  const drawn = useBoxes(ids)[id];
  const kind = useRead(s => lookup(s.doc, id)?.kind);
  const found = useRead(s => lookup(s.doc, id)?.el);
  const stacked = useRead(s => stackOf(s.doc, id) !== undefined);
  const placed = useRead(s => editingOf(s.doc, id, s).byPosition);
  const lifeline = useRead(s => {
    const f = lookup(s.doc, id);
    return (
      f?.kind === 'node' &&
      f.el.shape === 'lifeline' &&
      editingOf(s.doc, id, s).model === 'sequence'
    );
  });
  // A locked element is not moved or resized: its place reads as it is.
  const locked = useRead(s => lockedBy(s.doc, id) !== undefined);
  if (lifeline) return <LifelineSection id={id} />;
  if (!found || !kind || kind === 'edge' || stacked || !placed) return null;
  // A stack sizes itself round what it holds, and a region is drawn from
  // its rule's origin at the size its rule gives it.
  if (kind === 'group' && (found as DiagramGroup).layout) return null;
  const el = found as { x?: number; y?: number; w?: number; h?: number };
  const x = el.x ?? drawn?.x;
  const y = el.y ?? drawn?.y;
  const w = el.w ?? drawn?.w;
  const h = el.h ?? drawn?.h;
  if (x === undefined || y === undefined || w === undefined || h === undefined)
    return null;
  const box: Box = { x, y, w, h };
  // A place is moved where the element has one of its own, else given
  // as a new box.
  const moves = kind === 'group' || el.x !== undefined;
  const allowed = (key: (typeof PLACE)[number]) =>
    key === 'x' || key === 'y' ? (moves ? can.move : can.resize) : can.resize;
  const place = (key: (typeof PLACE)[number], v: number, more: boolean) => {
    const next = { ...box, [key]: v };
    if ((key === 'x' || key === 'y') && moves)
      run(moveBy, { ids: [id], by: { x: next.x - x, y: next.y - y } }, more);
    else run(resize, { id, box: next }, more);
  };
  const names = {
    x: [words.placeX, words.axisX],
    y: [words.placeY, words.axisY],
    w: [words.width, words.axisW],
    h: [words.height, words.axisH],
  } as const;
  return (
    <InspectorSection title={words.placeAndSize} data-section='place'>
      <div className='grid grid-cols-2 gap-2'>
        {PLACE.map(key => (
          <Allowed key={key} on={allowed(key) && !locked}>
            <NumberField
              data-field={key}
              label={names[key][0]}
              axis={names[key][1]}
              value={box[key]}
              {...(key === 'w' || key === 'h' ? { min: 1 } : {})}
              onCommit={(v, more) => {
                if (v !== null) place(key, v, more);
              }}
            />
          </Allowed>
        ))}
      </div>
    </InspectorSection>
  );
}

/** The tail's length of lifeline `id` as the canvas drew it. */
function useTailLength(id: Id): number | undefined {
  const session = useEditorSession();
  return React.useSyncExternalStore(
    session?.subscribe ?? NO_SUBSCRIBE,
    () => session?.getGeometry()?.nodes.find(n => n.id === id)?.stem,
    () => undefined
  );
}

const NO_SUBSCRIBE = (): (() => void) => () => {};

/** A row that says whether a setting is the layout's or set by hand, with
 *  a button that gives it back while it is set. */
function SetRow(props: {
  field: string;
  name: string;
  set: boolean;
  resetName: string;
  disabled: boolean;
  onReset(): void;
  children: React.ReactNode;
}): React.JSX.Element {
  const words = useEditorLabels();
  return (
    <div
      data-slot='inspector-field'
      data-field={props.field}
      data-set={props.set ? '' : undefined}
      className='grid gap-1'
    >
      <span className='flex min-h-6 items-center justify-between gap-2'>
        <span className={FIELD_LABEL}>
          {props.name}
          <span className='text-ink-soft'>
            {' · '}
            {props.set ? words.labelPlaceSet : words.labelPlaceAutomatic}
          </span>
        </span>
        {props.set ? (
          <Button
            variant='plain'
            size='sm'
            data-action={`reset-${props.field}`}
            aria-label={props.resetName}
            disabled={props.disabled}
            onClick={props.onReset}
          >
            {words.reset}
          </Button>
        ) : null}
      </span>
      {props.children}
    </div>
  );
}

/** A lifeline's place and size: its header's width and height and its
 *  tail's length, which the layout gives until a person sets them, each
 *  with a way back. Its place is the diagram's, so it has no X and Y. */
export function LifelineSection({ id }: { id: Id }): React.JSX.Element | null {
  const words = useEditorLabels();
  const run = useRun();
  const can = useAbilities();
  const node = useNode(id);
  const ids = React.useMemo(() => [id], [id]);
  const drawn = useBoxes(ids)[id];
  const tail = useTailLength(id);
  const store = useDiagramStore();
  const session = useEditorSession();
  const locked = useRead(s => lockedBy(s.doc, id) !== undefined);
  if (!node || !drawn) return null;
  const off = !can.resize || locked;
  const box: Box = {
    ...drawn,
    w: node.w ?? drawn.w,
    h: node.h ?? drawn.h,
  };
  const length = node.stem ?? tail ?? 0;
  return (
    <InspectorSection title={words.placeAndSize} data-section='place'>
      <SetRow
        field='header-size'
        name={words.headerSize}
        set={node.w !== undefined || node.h !== undefined}
        resetName={words.resetHeaderSize}
        disabled={off}
        onReset={() => run(patch, { id, set: { w: null, h: null } })}
      >
        <div className='grid grid-cols-2 gap-2'>
          {(['w', 'h'] as const).map(key => (
            <Allowed key={key} on={!off}>
              <NumberField
                data-field={key}
                label={key === 'w' ? words.width : words.height}
                axis={key === 'w' ? words.axisW : words.axisH}
                value={box[key]}
                min={1}
                onCommit={(v, more) => {
                  if (v !== null)
                    run(resize, { id, box: { ...box, [key]: v } }, more);
                }}
              />
            </Allowed>
          ))}
        </div>
      </SetRow>
      <SetRow
        field='tail'
        name={words.tail}
        set={node.stem !== undefined}
        resetName={words.resetTail}
        disabled={off}
        onReset={() => run(resize, { id, stem: null })}
      >
        <Allowed on={!off}>
          <NumberField
            data-field='stem'
            label={words.tail}
            value={length}
            min={0}
            className='w-24'
            onCommit={(v, more) => {
              if (v === null) return;
              // Never shorter than the last thing on the lifeline, as a
              // drag of its handle stops there.
              const g = session?.getGeometry();
              const stem = g
                ? sequenceSnap(
                    store.getState().doc,
                    { kind: 'tail', id, length: v },
                    {
                      boxes: Object.fromEntries(g.nodes.map(n => [n.id, n])),
                      lines: Object.fromEntries(
                        g.edges.map(e => [e.id, e.points])
                      ),
                    }
                  ).length
                : v;
              run(resize, { id, stem }, more);
            }}
          />
        </Allowed>
      </SetRow>
    </InspectorSection>
  );
}

/** How far the selected nodes are turned, in degrees: a number field
 *  from 0 to 359.99 that goes round past either end, a reset to upright
 *  shown while the angle is not 0, and two buttons that turn by a
 *  quarter, all through the `rotate` command, a run of arrow keys one
 *  undo step. Nodes that differ read as mixed; a quarter turn turns each
 *  from its own angle, as one step. Where one node may not be turned, one
 *  quiet line says why (`turnRefusal`, with the host's `rotate` switch),
 *  in the place of the field. Of several, the field turns those that may,
 *  and one quiet line says how many of the selection cannot be turned.
 *  Nothing for a selection holding anything but nodes. */
export function AngleSection({
  ids,
}: {
  ids: readonly Id[];
}): React.JSX.Element | null {
  const words = useEditorLabels();
  const can = useAbilities();
  const commands = useRunCommand();
  const step = useUndoStep();
  // The nodes that may turn with their angles, and how many may not, one
  // string so it compares by value; `no:<reason>` for one node that may
  // not turn, empty for nothing.
  const read = useRead(s => {
    const may: [Id, number][] = [];
    let refused = 0;
    for (const id of ids) {
      const found = lookup(s.doc, id);
      if (found?.kind !== 'node') return '';
      const reason = turnRefusal(s.doc, found.el, s, can.rotate);
      if (reason && ids.length === 1) return `no:${reason}`;
      if (reason) refused++;
      else may.push([id, found.el.angle ?? 0]);
    }
    return JSON.stringify({ refused, may });
  });
  if (read === '') return null;
  if (read.startsWith('no:')) {
    const reason = read.slice(3) as TurnRefusal;
    const line = words.cannotTurn[reason];
    if (!line) return null;
    return (
      <InspectorSection data-section='angle'>
        <p
          data-slot='inspector-field'
          data-field='angle'
          data-reason={reason}
          className='text-meta leading-snug text-ink-soft'
        >
          {line}
        </p>
      </InspectorSection>
    );
  }
  const { refused, may } = JSON.parse(read) as {
    refused: number;
    may: [Id, number][];
  };
  const cannot =
    refused > 0 ? (
      <p
        data-slot='inspector-field'
        data-field='angle-refused'
        className='text-meta leading-snug text-ink-soft'
      >
        {words.cannotTurnSome(refused)}
      </p>
    ) : null;
  if (may.length === 0)
    return <InspectorSection data-section='angle'>{cannot}</InspectorSection>;
  // The nodes that may turn, in the order selected, and their angles.
  const turning = may.map(([id]) => id);
  const angles = may.map(([, a]) => a);
  const first = angles[0] ?? 0;
  const mixed = angles.some(a => a !== first);
  /** Turns every selected node to `angle`, joining the step before when
   *  `continued`. */
  const turnTo = (angle: number, continued: boolean) =>
    step(continued, options =>
      commands.run('rotate', { ids: turning, angle }, options)
    );
  /** Turns each selected node by `by` from its own angle, as one step. */
  const turnBy = (by: number) => {
    if (!mixed) {
      turnTo(first + by, false);
      return;
    }
    turning.forEach((id, i) => {
      step(i > 0, options =>
        commands.run(
          'rotate',
          { ids: [id], angle: (angles[i] ?? 0) + by },
          options
        )
      );
    });
  };
  return (
    <InspectorSection data-section='angle'>
      <div
        data-slot='inspector-field'
        data-field='angle'
        data-mixed={mixed ? '' : undefined}
        className='grid gap-1'
      >
        <span className={FIELD_LABEL}>{words.angle}</span>
        <div className='flex items-center gap-1'>
          <NumberField
            label={words.angle}
            axis={words.degree}
            value={mixed ? MIXED : first}
            min={0}
            max={359.99}
            wrap={360}
            className='w-24'
            onCommit={(next, more) => {
              if (next !== null) turnTo(next, more);
            }}
          />
          <Button
            variant='plain'
            size='icon'
            data-action='turn-left'
            aria-label={words.turnLeft}
            title={words.turnLeft}
            onClick={() => turnBy(-90)}
          >
            <TurnLeftIcon />
          </Button>
          <Button
            variant='plain'
            size='icon'
            data-action='turn-right'
            aria-label={words.turnRight}
            title={words.turnRight}
            onClick={() => turnBy(90)}
          >
            <TurnRightIcon />
          </Button>
          {mixed || first !== 0 ? (
            <Button
              variant='plain'
              size='sm'
              data-action='reset-angle'
              aria-label={words.resetAngle}
              className='ms-auto'
              onClick={() => turnTo(0, false)}
            >
              {words.reset}
            </Button>
          ) : null}
        </div>
      </div>
      {cannot}
    </InspectorSection>
  );
}

/** Where one line's middle label sits: placed by the editor, or set by
 *  hand (dragged there) with a button that gives it back. Not for a
 *  message, whose label layout places. */
export function LabelPlaceSection({
  id,
}: {
  id: Id;
}): React.JSX.Element | null {
  const words = useEditorLabels();
  const run = useRun();
  const can = useAbilities();
  const edge = useEdge(id);
  const locked = useRead(s => lockedBy(s.doc, id) !== undefined);
  if (!edge?.label || edge.variant === 'message') return null;
  const set = edge.labelAt !== undefined;
  return (
    <InspectorSection data-section='label-place'>
      <div
        data-slot='inspector-field'
        data-field='label-place'
        className='flex min-h-8 items-center justify-between gap-2'
      >
        <span className='grid gap-0.5'>
          <span className='text-meta leading-snug text-ink-soft'>
            {words.labelPlace}
          </span>
          <span className='text-body'>
            {set ? words.labelPlaceSet : words.labelPlaceAutomatic}
          </span>
        </span>
        {set ? (
          <Button
            variant='plain'
            size='sm'
            data-action='reset-label-place'
            aria-label={words.resetLabelPlace}
            disabled={!can.move || locked}
            onClick={() => run(setLabelAt, { id, at: null })}
          >
            {words.reset}
          </Button>
        ) : null}
      </div>
    </InspectorSection>
  );
}

/** The shape section of several elements: the picker and the radius, when
 *  any of them takes either. */
export function SharedShape({
  colorPicker,
}: {
  colorPicker?: React.ComponentType<ColorPickerProps> | undefined;
} = {}): React.JSX.Element | null {
  const { values } = useStyle();
  if (!('shape' in values) && !('radius' in values)) return null;
  return (
    <InspectorSection data-section='label'>
      <ShapePicker />
      <RadiusField />
      <IconField colorPicker={colorPicker} />
    </InspectorSection>
  );
}
