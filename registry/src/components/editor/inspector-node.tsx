'use client';

// The inspector's sections for one element: its heading, its label or
// name, its shape with the corner radius and icon, its place and size,
// and where a line's middle label sits.

import type { DiagramNode, Id } from '@drawsmith/core';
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
  useAbilities,
  useBox,
  useEdge,
  useGroup,
  useIcons,
  useLabels,
  useNode,
  useShapes,
  useStyle,
  useStyleDefaults,
} from '@drawsmith/react/edit';
import * as React from 'react';
import {
  ChoiceField,
  InspectorSection,
  NumberField,
  TextField,
  useRead,
} from '@/components/editor/fields';
import {
  Allowed,
  nameOf,
  shown,
  useRun,
  useSetStyle,
} from '@/components/editor/inspector-parts';
import { useEditorLabels } from '@/components/editor/labels';
import { ShapePreview } from '@/components/editor/shape-preview';
import { MoreIcon } from '@/components/icons/more';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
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
export function IconField(): React.JSX.Element | null {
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
export function SharedShape(): React.JSX.Element | null {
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
