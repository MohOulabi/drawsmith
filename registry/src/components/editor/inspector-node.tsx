'use client';

// The inspector's sections for one element: its heading, its label or
// name, its shape with the corner radius and icon, its place and size,
// and where a line's middle label sits.

import type { Color, DiagramNode, IconPlace, Id } from '@drawsmith/core';
import {
  type Box,
  lookup,
  moveBy,
  patch,
  relabel,
  renameGroup,
  resize,
  type StylePatch,
  setLabelAt,
  styleReach,
} from '@drawsmith/core/edit';
import {
  MIXED,
  type Mixed,
  useAbilities,
  useBox,
  useDiagramStore,
  useEdge,
  useGroup,
  useIcons,
  useLabels,
  useNode,
  useShapes,
  useStyle,
  useStyleDefaults,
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
      <TextField
        data-field='name'
        label={words.groupName}
        value={label}
        onCommit={text =>
          run(patch, { id, set: { name: text.trim() || null } })
        }
      />
    );
  return (
    <Allowed on={editText}>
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
 *  where it has them, else where the canvas drew it. */
export function PlaceSection({ id }: { id: Id }): React.JSX.Element | null {
  const words = useEditorLabels();
  const run = useRun();
  const can = useAbilities();
  const drawn = useBox(id);
  const kind = useRead(s => lookup(s.doc, id)?.kind);
  const found = useRead(s => lookup(s.doc, id)?.el);
  if (!found || !kind || kind === 'edge') return null;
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
          <Allowed key={key} on={allowed(key)}>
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
            disabled={!can.move || edge.locked === true}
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
