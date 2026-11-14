'use client';

// The inspector's sections for how the selection looks: its colours, its
// text, its line with the arrowheads, and a line's ends.

import type { ArrowHead, Color, FontWeight, Routing } from '@drawsmith/core';
import { lookup, type StylePatch } from '@drawsmith/core/edit';
import {
  MIXED,
  type Mixed,
  useCommand,
  useEdgeEnds,
  useFontFamilies,
  useStyle,
  useStyleDefaults,
  useUndoStep,
} from '@drawsmith/react/edit';
import * as React from 'react';
import { BarButton } from '@/components/editor/bar-button';
import {
  type ColorPickerProps,
  ColourField,
} from '@/components/editor/colour-field';
import {
  ChoiceField,
  InspectorSection,
  NumberField,
  useRead,
} from '@/components/editor/fields';
import { HeadGlyph } from '@/components/editor/head-glyph';
import {
  Allowed,
  shown,
  useSetStyle,
} from '@/components/editor/inspector-parts';
import { type HeadName, useEditorLabels } from '@/components/editor/labels';
import { AlignBottomIcon } from '@/components/icons/align-bottom';
import { AlignMiddleIcon } from '@/components/icons/align-middle';
import { AlignTopIcon } from '@/components/icons/align-top';
import { DashIcon } from '@/components/icons/dash';
import { TextCenterIcon } from '@/components/icons/text-center';
import { TextLeftIcon } from '@/components/icons/text-left';
import { TextRightIcon } from '@/components/icons/text-right';
import { Toggle } from '@/components/ui/toggle';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { Toolbar } from '@/components/ui/toolbar';

/** The colours of the selection, one row each: the outline (or an
 *  edge's line), the fill and the text. */
export function ColourSection({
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
export function TextSection(): React.JSX.Element | null {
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
export function LineSection(): React.JSX.Element | null {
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
export function EndsSection(): React.JSX.Element | null {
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
