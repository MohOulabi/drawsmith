'use client';

import {
  type ArrowHead,
  type Color,
  type DiagramNode,
  type FontWeight,
  type Id,
  isUsableLink,
  type Routing,
} from '@drawsmith/core';
import {
  type Box,
  type Command,
  editorGrid,
  GRID_SIZE_MAX,
  GRID_SIZE_MIN,
  type GridStyle,
  lookup,
  moveBy,
  patch,
  relabel,
  renameGroup,
  resize,
  type StoreState,
  type StylePatch,
  setBackground,
  setCollapsed,
  setDirection,
  setFrame,
  setGrid,
  setGridSize,
  setLabelAt,
  styleReach,
} from '@drawsmith/core/edit';
import {
  MIXED,
  type Mixed,
  useAbilities,
  useBox,
  useCommand,
  useCommands,
  useDiagramStore,
  useEdge,
  useEdgeEnds,
  useFontFamilies,
  useGroup,
  useIcons,
  useLabels,
  useNode,
  useSelection,
  useShapes,
  useStyle,
  useStyleDefaults,
  useUndoStep,
} from '@drawsmith/react/edit';
import * as React from 'react';
import { ALIGN_CALLS } from '@/components/editor/arrange';
import { BarButton } from '@/components/editor/bar-button';
import {
  type ColorPickerProps,
  ColourField,
} from '@/components/editor/colour-field';
import {
  composing,
  InspectorSection,
  NumberField,
  TextField,
  useRead,
} from '@/components/editor/fields';
import { HeadGlyph } from '@/components/editor/head-glyph';
import {
  type DirectionName,
  type HeadName,
  useEditorLabels,
} from '@/components/editor/labels';
import { ShapePreview } from '@/components/editor/shape-preview';
import { AlignBottomIcon } from '@/components/icons/align-bottom';
import { AlignMiddleIcon } from '@/components/icons/align-middle';
import { AlignTopIcon } from '@/components/icons/align-top';
import { BringFrontIcon } from '@/components/icons/bring-front';
import { DashIcon } from '@/components/icons/dash';
import { EyeIcon } from '@/components/icons/eye';
import { EyeOffIcon } from '@/components/icons/eye-off';
import type { IconProps } from '@/components/icons/icon';
import { LockIcon } from '@/components/icons/lock';
import { MoreIcon } from '@/components/icons/more';
import { SendBackIcon } from '@/components/icons/send-back';
import { TextCenterIcon } from '@/components/icons/text-center';
import { TextLeftIcon } from '@/components/icons/text-left';
import { TextRightIcon } from '@/components/icons/text-right';
import { UnlockIcon } from '@/components/icons/unlock';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Toggle } from '@/components/ui/toggle';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { Toolbar } from '@/components/ui/toolbar';
import { cn } from '@/lib/utils';

/** The shapes the shape picker offers as segments; every other shape is
 *  in the menu after them. */
export const PICKER_SHAPES: readonly (readonly [string, number])[] = [
  ['rect', 26],
  ['round', 26],
  ['stadium', 26],
  ['diamond', 22],
];

/** Whether `text`, trimmed, is a link a document keeps: the rule the
 *  document's own reader applies. */
export function usableLink(text: string): boolean {
  return isUsableLink(text.trim());
}

/** Runs a command as one undo step, or with `continued` as part of the
 *  step this control made last. */
function useRun(): <A>(
  command: Command<A>,
  args: A,
  continued?: boolean
) => void {
  const store = useDiagramStore();
  const step = useUndoStep();
  return React.useCallback(
    <A,>(command: Command<A>, args: A, continued = false) =>
      step(continued, options => store.run(command, args, options)),
    [store, step]
  );
}

/** A style change to the selection through `useStyle`, a run of arrow-key
 *  steps being one undo step. */
function useSetStyle(): (patch: StylePatch, continued?: boolean) => void {
  const { setStyle } = useStyle();
  const step = useUndoStep();
  return (change, continued = false) =>
    step(continued, options => setStyle(change, options));
}

/** A default as a field shows it while unset. */
function shown(value: number | string | undefined): string | undefined {
  return value === undefined ? undefined : String(value);
}

/** The name an element is shown by: its own name, else its label. */
function nameOf(el: { name?: string; label?: string } | undefined): string {
  return el?.name ?? el?.label ?? '';
}

/** The heading: what is selected (its kind, and a node's shape) over its
 *  name, or how many are selected, or the diagram. */
function Heading({ ids }: { ids: readonly Id[] }): React.JSX.Element {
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
  let line = words.nothingSelected;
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

/** The fields inside it turned off while `on` is false: a fieldset that
 *  takes no room of its own, so the fields keep their places in the
 *  layout. */
function Allowed({
  on,
  children,
}: {
  on: boolean;
  children: React.ReactNode;
}): React.JSX.Element {
  return (
    <fieldset disabled={!on} className='contents'>
      {children}
    </fieldset>
  );
}

/** The label of one node or edge, the title of a frame (drawn on it), or
 *  the name of a group that is not drawn (shown only in lists): each with
 *  its own word, so naming a group never draws a title. */
function LabelField({ id }: { id: Id }): React.JSX.Element | null {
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
function ShapePicker(): React.JSX.Element | null {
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
function RadiusField(): React.JSX.Element | null {
  const words = useEditorLabels();
  const { values } = useStyle();
  const defaults = useStyleDefaults();
  const set = useSetStyle();
  const all = useShapes();
  const shapes = useRead(s => {
    const out = new Set<string>();
    // What a change reaches: a group that is not drawn stands for what it
    // holds, a frame for itself.
    for (const id of styleReach(s.doc, s.selection)) {
      const found = lookup(s.doc, id);
      if (found?.kind === 'node')
        out.add((found.el as DiagramNode).shape ?? 'rect');
      else if (found?.kind === 'group') out.add('');
    }
    return [...out].sort().join('\n');
  });
  const rounded = React.useMemo(() => {
    const byName = new Map(all.map(s => [s.name as string, s]));
    return shapes.split('\n').every(name => {
      if (name === '') return true;
      const shape = byName.get(name);
      return shape?.hasRadius === true;
    });
  }, [all, shapes]);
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

/** The selected nodes' icon, from the icon sets given to the editor,
 *  when there are any. */
function IconField(): React.JSX.Element | null {
  const words = useEditorLabels();
  const icons = useIcons();
  const { values } = useStyle();
  const names = React.useMemo(
    () => [...new Set(icons.sets.flatMap(s => s.names))].sort(),
    [icons.sets]
  );
  if (!('icon' in values) || names.length === 0) return null;
  return (
    <ChoiceField
      field='icon'
      label={words.icon}
      value={values.icon}
      byDefault={words.noIcon}
      options={names.map(n => ({ value: n, label: n }))}
      onChange={name => icons.setIcon(name)}
    />
  );
}

const PLACE = ['x', 'y', 'w', 'h'] as const;

/** Where one node or frame is and how big: the document's own numbers
 *  where it has them, else where the canvas drew it. */
function PlaceSection({ id }: { id: Id }): React.JSX.Element | null {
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
function LabelPlaceSection({ id }: { id: Id }): React.JSX.Element | null {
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

/** The colours of the selection, one row each: the outline (or an
 *  edge's line), the fill and the text. */
function ColourSection({
  colorPicker,
}: {
  colorPicker: React.ComponentType<ColorPickerProps> | undefined;
}): React.JSX.Element | null {
  const words = useEditorLabels();
  const { values } = useStyle();
  const set = useSetStyle();
  const lines = useRead(
    s =>
      s.selection.length > 0 &&
      s.selection.every(id => lookup(s.doc, id)?.kind === 'edge')
  );
  if (!('color' in values) && !('fill' in values) && !('textColor' in values))
    return null;
  const value = (key: 'color' | 'fill' | 'textColor') =>
    (values[key] ?? null) as Color | null | Mixed;
  return (
    <InspectorSection title={words.colour} data-section='colour'>
      {'color' in values ? (
        <ColourField
          field='color'
          label={lines ? words.line : words.outline}
          value={value('color')}
          colorPicker={colorPicker}
          onChange={(color, more) => set({ color }, more)}
        />
      ) : null}
      {'fill' in values ? (
        <ColourField
          field='fill'
          label={words.fill}
          value={value('fill')}
          colorPicker={colorPicker}
          onChange={(fill, more) => set({ fill }, more)}
        />
      ) : null}
      {'textColor' in values ? (
        <ColourField
          field='textColor'
          label={words.textColour}
          value={value('textColor')}
          colorPicker={colorPicker}
          onChange={(textColor, more) => set({ textColor }, more)}
        />
      ) : null}
    </InspectorSection>
  );
}

/** The value a select shows for a field left to the theme. */
const DEFAULT = 'default';

/** A choice from a list, as the inspector draws it: its name above, the
 *  list below; the theme's default first when `byDefault` is given. */
export function ChoiceField<T extends string | number>({
  label,
  field,
  value,
  options,
  onChange,
  byDefault,
  className,
}: {
  label: string;
  field: string;
  value: T | null | Mixed | undefined;
  options: readonly { value: T; label: string; picture?: React.ReactNode }[];
  onChange(value: T | null): void;
  byDefault?: string;
  className?: string;
}): React.JSX.Element {
  const words = useEditorLabels();
  const id = React.useId();
  const current =
    value === MIXED || value === undefined
      ? undefined
      : value === null
        ? byDefault === undefined
          ? undefined
          : DEFAULT
        : String(value);
  return (
    <div
      data-slot='inspector-field'
      data-field={field}
      data-mixed={value === MIXED ? '' : undefined}
      className={cn('grid min-w-0 gap-1', className)}
    >
      <span id={id} className='text-meta leading-snug text-ink-soft'>
        {label}
      </span>
      <Select
        {...(current === undefined ? { value: '' } : { value: current })}
        onValueChange={next => {
          if (next === DEFAULT) onChange(null);
          else {
            const found = options.find(o => String(o.value) === next);
            if (found) onChange(found.value);
          }
        }}
      >
        <SelectTrigger aria-labelledby={id}>
          <SelectValue placeholder={value === MIXED ? words.mixed : ''} />
        </SelectTrigger>
        <SelectContent>
          {byDefault !== undefined ? (
            <SelectItem value={DEFAULT}>{byDefault}</SelectItem>
          ) : null}
          {options.map(o => (
            <SelectItem key={String(o.value)} value={String(o.value)}>
              <span className='flex items-center gap-2'>
                {o.picture}
                {o.label}
              </span>
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

const FONT_KEYS = ['sans', 'serif', 'mono', 'rounded'] as const;
const WEIGHTS = [400, 500, 600, 700] as const;
const ALIGN_ICONS = {
  left: TextLeftIcon,
  center: TextCenterIcon,
  right: TextRightIcon,
} as const;

const VALIGN_ICONS = {
  top: AlignTopIcon,
  middle: AlignMiddleIcon,
  bottom: AlignBottomIcon,
} as const;

/** Where the selected nodes' labels sit, across and up and down: style
 *  fields like the rest, each change one undo step. A field left to the
 *  default reads as the default (centred, in the middle). */
function TextAlign(): React.JSX.Element | null {
  const words = useEditorLabels();
  const { values } = useStyle();
  const set = useSetStyle();
  const id = `align-${React.useId()}`;
  if (!('align' in values)) return null;
  const across = values.align === MIXED ? '' : (values.align ?? 'center');
  const down = values.valign === MIXED ? '' : (values.valign ?? 'middle');
  return (
    <div
      data-slot='inspector-field'
      data-field='align'
      data-mixed={
        values.align === MIXED || values.valign === MIXED ? '' : undefined
      }
      className='grid gap-1'
    >
      <span id={id} className='text-meta leading-snug text-ink-soft'>
        {words.textAlign}
      </span>
      <div className='grid grid-cols-2 gap-1.5'>
        <ToggleGroup
          type='single'
          aria-labelledby={id}
          value={across}
          onValueChange={next => {
            if (next)
              set({
                align: next === 'center' ? null : (next as 'left' | 'right'),
              });
          }}
          className='w-full'
        >
          {(['left', 'center', 'right'] as const).map(a => {
            const Icon = ALIGN_ICONS[a];
            return (
              <ToggleGroupItem
                key={a}
                value={a}
                data-value={a}
                aria-label={words.textAligns[a]}
                title={words.textAligns[a]}
                className='h-[30px] px-0'
              >
                <Icon size={18} />
              </ToggleGroupItem>
            );
          })}
        </ToggleGroup>
        <ToggleGroup
          type='single'
          aria-labelledby={id}
          data-field='valign'
          value={down}
          onValueChange={next => {
            if (next)
              set({
                valign: next === 'middle' ? null : (next as 'top' | 'bottom'),
              });
          }}
          className='w-full'
        >
          {(['top', 'middle', 'bottom'] as const).map(a => {
            const Icon = VALIGN_ICONS[a];
            return (
              <ToggleGroupItem
                key={a}
                value={a}
                data-value={a}
                aria-label={words.textVAligns[a]}
                title={words.textVAligns[a]}
                className='h-[30px] px-0'
              >
                <Icon size={18} />
              </ToggleGroupItem>
            );
          })}
        </ToggleGroup>
      </div>
    </div>
  );
}

/** The font choices that are drawn: the bundled family, then each family
 *  of the font set, by the key it stands for when it stands for one, so a
 *  document keeps naming the theme's keys. A font the document names that
 *  draws as one of them reads as that one; one that draws in the default
 *  font with no face of its own is added as itself, marked so. */
function useFontChoices(value: unknown): {
  options: { value: string; label: string }[];
  shown: string | null | Mixed | undefined;
} {
  const words = useEditorLabels();
  const families = useFontFamilies();
  return React.useMemo(() => {
    const options: { value: string; label: string }[] = [];
    const same = new Map<string, string>();
    for (const f of families) {
      const key = f.bundled ? 'sans' : f.keys.find(k => k !== 'sans');
      const v = key ?? f.value;
      options.push({ value: v, label: f.family });
      same.set(f.value.toLowerCase(), v);
      for (const k of f.keys) if (!f.bundled || k === 'sans') same.set(k, v);
    }
    if (typeof value !== 'string') return { options, shown: value as Mixed };
    const shown = same.get(value.toLowerCase()) ?? same.get(value);
    if (shown !== undefined) return { options, shown };
    const name = (FONT_KEYS as readonly string[]).includes(value)
      ? words.fontKeys[value as (typeof FONT_KEYS)[number]]
      : value;
    return {
      options: [...options, { value, label: words.fontInDefault(name) }],
      shown: value,
    };
  }, [families, value, words]);
}

/** The font, size, weight and alignment of the selection's text. */
function TextSection(): React.JSX.Element | null {
  const words = useEditorLabels();
  const { values } = useStyle();
  const defaults = useStyleDefaults();
  const set = useSetStyle();
  const fonts = useFontChoices(values.font);
  if (!('font' in values) && !('fontSize' in values)) return null;
  return (
    <InspectorSection title={words.text} data-section='text'>
      {'font' in values && fonts.options.length > 1 ? (
        <ChoiceField
          field='font'
          label={words.font}
          value={fonts.shown}
          byDefault={words.byDefault}
          options={fonts.options}
          onChange={font => set({ font: font as StylePatch['font'] })}
        />
      ) : null}
      <div className='grid grid-cols-2 gap-2'>
        {'fontSize' in values ? (
          <NumberField
            data-field='fontSize'
            label={words.fontSize}
            value={values.fontSize ?? null}
            placeholder={shown(defaults.fontSize)}
            min={1}
            max={1000}
            clearable
            onCommit={(fontSize, more) => set({ fontSize }, more)}
          />
        ) : null}
        {'fontWeight' in values ? (
          <ChoiceField
            field='fontWeight'
            label={words.fontWeight}
            value={values.fontWeight}
            byDefault={words.byDefault}
            options={WEIGHTS.map(w => ({
              value: w,
              label: words.fontWeights[String(w) as '400'],
            }))}
            onChange={fontWeight =>
              set({ fontWeight: fontWeight as FontWeight | null })
            }
          />
        ) : null}
      </div>
      <TextAlign />
    </InspectorSection>
  );
}

const ROUTINGS = ['straight', 'orthogonal', 'curved'] as const;
const HEADS: readonly HeadName[] = [
  'none',
  'solid',
  'open',
  'triangle',
  'diamond',
  'diamondFilled',
  'circle',
  'dot',
  'cross',
  'bar',
  'lollipop',
  'one',
  'zeroOrOne',
  'oneOrMany',
  'zeroOrMany',
];

/** The line's weight, and for edges the routing, the dash and the marks
 *  at each end, each drawn as it looks. */
function LineSection(): React.JSX.Element | null {
  const words = useEditorLabels();
  const { values } = useStyle();
  const defaults = useStyleDefaults();
  const set = useSetStyle();
  const routingId = React.useId();
  const edges = 'fromHead' in values || 'routing' in values || 'dash' in values;
  if (!edges && !('strokeWidth' in values)) return null;
  const routing = values.routing;
  const dash = values.dash;
  return (
    <InspectorSection title={words.line} data-section='line'>
      {'routing' in values ? (
        <div className='grid gap-1' data-field='routing'>
          <span id={routingId} className='text-meta leading-snug text-ink-soft'>
            {words.routing}
          </span>
          <ToggleGroup
            type='single'
            aria-labelledby={routingId}
            value={routing === MIXED || !routing ? '' : routing}
            onValueChange={next => {
              if (next) set({ routing: next as Routing });
            }}
            className='w-full'
          >
            {ROUTINGS.map(r => (
              <ToggleGroupItem
                key={r}
                value={r}
                data-value={r}
                className='h-[30px] px-1.5 text-meta'
              >
                {words.routings[r]}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </div>
      ) : null}
      <div className='grid grid-cols-2 items-end gap-2'>
        {'strokeWidth' in values ? (
          <NumberField
            data-field='strokeWidth'
            label={words.lineWeight}
            value={values.strokeWidth ?? null}
            placeholder={shown(defaults.strokeWidth)}
            min={0}
            max={100}
            step={0.2}
            clearable
            onCommit={(strokeWidth, more) => set({ strokeWidth }, more)}
          />
        ) : null}
        {'dash' in values ? (
          <Toggle
            data-field='dash'
            pressed={dash === true}
            onPressedChange={on => set({ dash: on || null })}
            className='h-8 justify-start border-rule-strong edge-line px-2'
          >
            <DashIcon size={18} />
            {words.dashed}
          </Toggle>
        ) : null}
      </div>
      {'fromHead' in values || 'toHead' in values ? (
        <div className='grid grid-cols-2 gap-2'>
          {(['fromHead', 'toHead'] as const).map(key =>
            key in values ? (
              <ChoiceField
                key={key}
                field={key}
                label={key === 'fromHead' ? words.startHead : words.endHead}
                value={values[key] as HeadName | null | Mixed}
                byDefault={words.byDefault}
                options={HEADS.map(h => ({
                  value: h,
                  label: words.heads[h],
                  picture: (
                    <HeadGlyph
                      head={h}
                      end={key === 'fromHead' ? 'start' : 'end'}
                    />
                  ),
                }))}
                onChange={head => set({ [key]: head as ArrowHead | null })}
              />
            ) : null
          )}
        </div>
      ) : null}
    </InspectorSection>
  );
}

const END_SIDES = ['top', 'right', 'bottom', 'left'] as const;

/** The ends of the one selected line: for each end its side (automatic,
 *  one of the four, or a port the node's shape names) and, on a side, its
 *  place along it as a percentage, empty for the middle; then the bends
 *  set by hand with Clear bends. Each change is one undo step, a run of
 *  arrow keys on a place one; the keyboard reaches all of it here. */
function EndsSection(): React.JSX.Element | null {
  const words = useEditorLabels();
  const ends = useEdgeEnds();
  const clear = useCommand('clearWaypoints');
  const step = useUndoStep();
  if (!ends.id || !ends.from || !ends.to) return null;
  return (
    <InspectorSection title={words.lineEnds} data-section='ends'>
      <Allowed on={ends.enabled}>
        <div className='grid grid-cols-2 gap-2'>
          {(['from', 'to'] as const).map(end => {
            const value = ends[end];
            if (!value?.sided) return null;
            const onSide =
              value.port !== null &&
              (END_SIDES as readonly string[]).includes(value.port);
            return (
              <div key={end} className='grid min-w-0 gap-2'>
                <ChoiceField
                  field={end === 'from' ? 'fromPort' : 'toPort'}
                  label={end === 'from' ? words.startSide : words.endSide}
                  value={value.port}
                  byDefault={words.endSides.automatic}
                  options={[
                    ...END_SIDES.map(side => ({
                      value: side as string,
                      label: words.endSides[side],
                    })),
                    ...value.ports.map(port => ({ value: port, label: port })),
                  ]}
                  onChange={port => ends.setPort(end, port)}
                />
                {onSide ? (
                  <NumberField
                    data-field={end === 'from' ? 'fromAt' : 'toAt'}
                    label={end === 'from' ? words.startPlace : words.endPlace}
                    value={
                      value.at === null ? null : Math.round(value.at * 100)
                    }
                    placeholder={words.placeAutomatic}
                    min={0}
                    max={100}
                    step={1}
                    clearable
                    onCommit={(percent, more) =>
                      step(more, options =>
                        ends.setPlace(
                          end,
                          percent === null ? null : percent / 100,
                          options
                        )
                      )
                    }
                  />
                ) : null}
              </div>
            );
          })}
        </div>
      </Allowed>
      {ends.bends > 0 ? (
        <div
          data-slot='inspector-field'
          data-field='bends'
          className='flex items-center justify-between gap-2'
        >
          <span className='grid gap-0.5'>
            <span className='text-meta leading-snug text-ink-soft'>
              {words.bends}
            </span>
            <span className='text-ui'>{words.bendCount(ends.bends)}</span>
          </span>
          <Toolbar
            aria-label={words.bends}
            className='h-auto min-h-0 border-0 bg-transparent p-0'
          >
            <BarButton
              data-command='clearWaypoints'
              label={clear.label}
              shortcut={clear.shortcut}
              enabled={clear.enabled}
              onClick={() => clear.run()}
            >
              {clear.label}
            </BarButton>
          </Toolbar>
        </div>
      ) : null}
    </InspectorSection>
  );
}

/** A group's or a frame's own fields: whether it is a group (not drawn)
 *  or a frame (drawn), as a choice of two, each with what it means in one
 *  line and the chosen one marked, one undo step to change; and for a
 *  frame whether it is collapsed. */
function GroupSection({ id }: { id: Id }): React.JSX.Element | null {
  const words = useEditorLabels();
  const run = useRun();
  const kind = useRead(s => {
    const found = lookup(s.doc, id);
    if (found?.kind !== 'group') return undefined;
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
    </InspectorSection>
  );
}

/** A node's link, read and set as a style field of the one node
 *  selected, and said to be unusable in words when it cannot be one. */
function LinkSection(): React.JSX.Element | null {
  const words = useEditorLabels();
  const { values } = useStyle();
  const set = useSetStyle();
  if (!('link' in values)) return null;
  const link = values.link === MIXED ? '' : (values.link ?? '');
  return (
    <InspectorSection data-section='link'>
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

/** Align and space evenly when there are enough to, to front and to
 *  back, lock and hide: one small toolbar, one tab stop. */
function ArrangeSection({ count }: { count: number }): React.JSX.Element {
  const words = useEditorLabels();
  const values = useCommands(ALIGN_CALLS);
  const front = useCommand('bringToFront');
  const back = useCommand('sendToBack');
  const lock = useCommand('setLocked');
  const hide = useCommand('setHidden');
  const locked = useRead(s => allSelected(s, 'locked'));
  const hidden = useRead(s => allSelected(s, 'hidden'));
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
        <BarButton
          data-command='bringToFront'
          label={front.label}
          icon={<BringFrontIcon />}
          shortcut={front.shortcut}
          enabled={front.enabled}
          onClick={() => front.run()}
        />
        <BarButton
          data-command='sendToBack'
          label={back.label}
          icon={<SendBackIcon />}
          shortcut={back.shortcut}
          enabled={back.enabled}
          onClick={() => back.run()}
        />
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
    </InspectorSection>
  );
}

const DIRECTIONS: readonly DirectionName[] = ['TB', 'BT', 'LR', 'RL'];
const GRIDS: readonly GridStyle[] = ['none', 'dots', 'lines'];

/** With nothing selected: the diagram's direction, background and grid,
 *  with the grid's size while it is shown. */
function DiagramSections({
  colorPicker,
}: {
  colorPicker: React.ComponentType<ColorPickerProps> | undefined;
}): React.JSX.Element {
  const words = useEditorLabels();
  const run = useRun();
  const direction = useRead(s => s.doc.direction ?? 'TB');
  const background = useRead(s => s.doc.background ?? null);
  const grid = useRead(s => editorGrid(s.doc).style);
  const gridSize = useRead(s => editorGrid(s.doc).size);
  const directionId = React.useId();
  const gridId = React.useId();
  return (
    <>
      <InspectorSection data-section='diagram'>
        <div className='grid gap-1' data-field='direction'>
          <span
            id={directionId}
            className='text-meta leading-snug text-ink-soft'
          >
            {words.direction}
          </span>
          <ToggleGroup
            type='single'
            aria-labelledby={directionId}
            value={direction}
            onValueChange={next => {
              if (next) run(setDirection, { direction: next as DirectionName });
            }}
            className='w-full'
          >
            {DIRECTIONS.map(d => (
              <ToggleGroupItem
                key={d}
                value={d}
                data-value={d}
                className='h-[30px] px-1 text-meta'
              >
                {words.directions[d]}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </div>
      </InspectorSection>
      <InspectorSection data-section='background'>
        <ColourField
          field='background'
          label={words.background}
          value={background}
          colorPicker={colorPicker}
          onChange={(color, more) => run(setBackground, { color }, more)}
        />
      </InspectorSection>
      <InspectorSection title={words.gridStyle} data-section='grid'>
        <span id={gridId} className='sr-only'>
          {words.gridStyle}
        </span>
        <ToggleGroup
          type='single'
          aria-labelledby={gridId}
          data-field='grid'
          value={grid}
          onValueChange={next => {
            if (next) run(setGrid, { grid: next as GridStyle });
          }}
          className='w-full'
        >
          {GRIDS.map(g => (
            <ToggleGroupItem
              key={g}
              value={g}
              data-value={g}
              className='h-[30px] px-1 text-meta'
            >
              {words.gridStyles[g]}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
        {grid === 'none' ? null : (
          <NumberField
            data-field='gridSize'
            label={words.gridSize}
            value={gridSize}
            min={GRID_SIZE_MIN}
            max={GRID_SIZE_MAX}
            onCommit={(size, more) => {
              if (size !== null) run(setGridSize, { size }, more);
            }}
          />
        )}
      </InspectorSection>
    </>
  );
}

/** What `Inspector` takes. */
export interface InspectorProps
  extends Omit<React.ComponentProps<'div'>, 'children'> {
  /** A host's own colour picker, drawn in each colour field's popover
   *  under the swatches in place of the registry's `ColourPicker`. */
  colorPicker?: React.ComponentType<ColorPickerProps>;
  /** The sections, in place of the ones for the selection. */
  children?: React.ReactNode;
}

/**
 * The inspector, for the panels column: a panel for what is selected on
 * the canvas, or for the diagram when nothing is. What is selected and
 * its kind are its heading; then each section and field shows only when
 * the selection has it: the label, the shape drawn from its own node, the
 * place and size, the colours (each a row that opens swatches and a
 * picker), a node's link, the
 * text, the line with its arrowheads drawn, the corner radius where the
 * shape has one, and arranging; for one group or frame, after its name or
 * title, whether it is drawn as a frame (and for a frame whether it is
 * collapsed). With nothing selected, the
 * diagram's direction, background and grid. A value the selection does
 * not share reads as mixed and is never written back unless a new one is
 * typed or chosen. Typed values are set on Enter or on leaving the field
 * and Escape puts them back; every change is one undo step, and a run of
 * arrow-key steps on a number is one.
 */
export function Inspector({
  colorPicker,
  children,
  className,
  ...props
}: InspectorProps): React.JSX.Element {
  const { ids } = useSelection();
  const { readOnly } = useAbilities();
  return (
    <div
      data-slot='inspector'
      data-empty={ids.length === 0 || undefined}
      data-multiple={ids.length > 1 || undefined}
      className={cn('flex min-h-0 flex-col text-ui text-ink', className)}
      // Enter in a field ends its edit; keep the composition's own Enter.
      onKeyDownCapture={e => {
        if (e.key === 'Enter' && composing(e.nativeEvent)) e.stopPropagation();
      }}
      {...props}
    >
      <Heading ids={ids} />
      {/* A read-only editor shows every value and changes none. */}
      <Allowed on={!readOnly}>
        {children ?? <InspectorSections colorPicker={colorPicker} />}
      </Allowed>
    </div>
  );
}

/**
 * The inspector's own sections for what is selected, or for the diagram
 * when nothing is, without its heading: what a host that gives the
 * inspector sections of its own can still offer, under a disclosure say.
 */
export function InspectorSections({
  colorPicker,
}: Pick<InspectorProps, 'colorPicker'>): React.JSX.Element {
  const { ids } = useSelection();
  const one = ids.length === 1 ? (ids[0] as Id) : null;
  if (ids.length === 0) return <DiagramSections colorPicker={colorPicker} />;
  return (
    <>
      {one ? (
        <InspectorSection data-section='label'>
          <LabelField key={one} id={one} />
          <ShapePicker />
          <RadiusField />
          <IconField />
        </InspectorSection>
      ) : (
        <SharedShape />
      )}
      {/* What a group is comes first: drawn as a frame or not. */}
      {one ? <GroupSection id={one} /> : null}
      {one ? <PlaceSection key={`place:${one}`} id={one} /> : null}
      {one ? <LabelPlaceSection key={`label-place:${one}`} id={one} /> : null}
      <ColourSection colorPicker={colorPicker} />
      {one ? <LinkSection key={`link:${one}`} /> : null}
      <TextSection />
      <LineSection />
      {one ? <EndsSection /> : null}
      <ArrangeSection count={ids.length} />
    </>
  );
}

/** The shape section of several elements: the picker and the radius, when
 *  any of them takes either. */
function SharedShape(): React.JSX.Element | null {
  const { values } = useStyle();
  if (!('shape' in values) && !('radius' in values)) return null;
  return (
    <InspectorSection data-section='label'>
      <ShapePicker />
      <RadiusField />
      <IconField />
    </InspectorSection>
  );
}
