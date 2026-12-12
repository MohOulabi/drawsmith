'use client';

// The inspector's sections for how the selection looks: its colours, its
// text, its line with the arrowheads, and a line's ends.

import {
  type ArrowHead,
  type Color,
  type DiagramNode,
  type EdgeJumps,
  type FontWeight,
  GRADIENT_DIRECTIONS,
  type GradientDirection,
  type Id,
  type Routing,
} from '@drawsmith/core';
import {
  isSide,
  lookup,
  type StylePatch,
  styleReach,
} from '@drawsmith/core/edit';
import { unlikeEnds } from '@drawsmith/core/routing/edit';
import {
  MIXED,
  type Mixed,
  useAbilities,
  useCommand,
  useEdgeEnds,
  useFontFamilies,
  useLabels,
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
  FIELD_LABEL,
  InspectorSection,
  NumberField,
  useRead,
} from '@/components/editor/fields';
import { HeadGlyph } from '@/components/editor/head-glyph';
import {
  Allowed,
  shown,
  useDraws,
  useSetStyle,
} from '@/components/editor/inspector-parts';
import { type HeadName, useEditorLabels } from '@/components/editor/labels';
import { AlignBottomIcon } from '@/components/icons/align-bottom';
import { AlignMiddleIcon } from '@/components/icons/align-middle';
import { AlignTopIcon } from '@/components/icons/align-top';
import { TextCenterIcon } from '@/components/icons/text-center';
import { TextLeftIcon } from '@/components/icons/text-left';
import { TextRightIcon } from '@/components/icons/text-right';
import { Slider } from '@/components/ui/slider';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { Toolbar } from '@/components/ui/toolbar';

/**
 * How opaque the selection is drawn, in percent: a slider with the number
 * beside it. The document keeps a fraction, and none at all at 100, which
 * is what an element that says nothing is drawn at, so fading something
 * and bringing it back leaves the document as it was. A drag is one undo
 * step and so is a run of arrow keys; elements that differ read as mixed
 * and are left alone until a value is chosen.
 */
function OpacityField(): React.JSX.Element | null {
  const words = useEditorLabels();
  const { values } = useStyle();
  const { readOnly } = useAbilities();
  const set = useSetStyle();
  // Whether the slider's next change follows another of the same drag or
  // run of keys.
  const running = React.useRef(false);
  const rest = () => {
    running.current = false;
  };
  if (!('opacity' in values)) return null;
  const mixed = values.opacity === MIXED;
  const percent =
    typeof values.opacity === 'number' ? Math.round(values.opacity * 100) : 100;
  const write = (next: number, continued: boolean) => {
    const whole = Math.min(100, Math.max(0, Math.round(next)));
    set({ opacity: whole === 100 ? null : whole / 100 }, continued);
  };
  return (
    <div
      data-slot='inspector-field'
      data-field='opacity'
      data-mixed={mixed ? '' : undefined}
      className='grid gap-1'
    >
      <span className={FIELD_LABEL}>{words.opacity}</span>
      <div className='grid grid-cols-[minmax(0,1fr)_84px] items-center gap-3'>
        <Slider
          value={[percent]}
          min={0}
          max={100}
          step={1}
          disabled={readOnly}
          thumbLabels={[words.opacity]}
          thumbProps={{
            'aria-valuetext': mixed
              ? words.mixed
              : words.percent(percent / 100),
          }}
          // Elements that differ have no one value to draw as chosen.
          className={
            mixed ? '[&_[data-slot=slider-range]]:bg-rule-strong' : undefined
          }
          onPointerDown={rest}
          onPointerUp={rest}
          onPointerCancel={rest}
          onBlur={rest}
          onValueChange={([next]) => {
            if (next === undefined) return;
            write(next, running.current);
            running.current = true;
          }}
        />
        <NumberField
          label={words.opacity}
          axis='%'
          value={mixed ? MIXED : percent}
          min={0}
          max={100}
          step={1}
          onCommit={(next, more) => {
            if (next !== null) write(next, more);
          }}
        />
      </div>
    </div>
  );
}

/**
 * The shadow the selection casts: None, then each shadow the theme draws,
 * by its name in the labels, or as the theme writes it when the labels
 * have none. A name the theme does not draw is listed as written, so it
 * can be seen and cleared. Offered for frames, and for nodes only where
 * every selected shape draws a fill, so words with no box are not offered
 * one; a line casts none.
 */
function ShadowField({ fill }: { fill: boolean }): React.JSX.Element | null {
  const words = useEditorLabels();
  const { values, shadows } = useStyle();
  const set = useSetStyle();
  if (!('shadow' in values) || !fill) return null;
  const value = values.shadow;
  const names =
    typeof value === 'string' && !shadows.includes(value)
      ? [...shadows, value]
      : shadows;
  return (
    <ChoiceField
      field='shadow'
      label={words.shadow}
      value={value}
      byDefault={words.noShadow}
      options={names.map(name => ({
        value: name,
        label: Object.hasOwn(words.shadows, name)
          ? words.shadows[name as keyof typeof words.shadows]
          : name,
      }))}
      onChange={shadow => set({ shadow })}
    />
  );
}

/** The colours of the selection, one row each: the outline (or an
 *  edge's line), the fill and the text; and under them how opaque it is
 *  drawn and the shadow it casts. */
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
  // A colour is offered only where every selected shape draws it: words
  // with no box have no outline and no fill.
  const draws = useDraws();
  const has = {
    color: 'color' in values && draws.outline,
    fill: 'fill' in values && draws.fill,
    textColor: 'textColor' in values,
    // Only lines have labels on a ground of their own.
    labelFill: 'labelFill' in values && lines,
  };
  if (!has.color && !has.fill && !has.textColor && !('opacity' in values))
    return null;
  const value = (key: 'color' | 'fill' | 'textColor' | 'labelFill') =>
    (values[key] ?? null) as Color | null | Mixed;
  return (
    <InspectorSection title={words.colour} data-section='colour'>
      {has.color ? (
        <ColourField
          field='color'
          label={lines ? words.line : words.outline}
          value={value('color')}
          colorPicker={colorPicker}
          onChange={(color, more) => set({ color }, more)}
        />
      ) : null}
      {has.fill ? (
        <ColourField
          field='fill'
          label={words.fill}
          value={value('fill')}
          colorPicker={colorPicker}
          onChange={(fill, more) => set({ fill }, more)}
        />
      ) : null}
      {has.fill && 'gradient' in values ? (
        <GradientFields colorPicker={colorPicker} />
      ) : null}
      {has.textColor ? (
        <ColourField
          field='textColor'
          label={words.textColour}
          value={value('textColor')}
          colorPicker={colorPicker}
          onChange={(textColor, more) => set({ textColor }, more)}
        />
      ) : null}
      {has.labelFill ? (
        <ColourField
          field='labelFill'
          label={words.labelFill}
          value={value('labelFill')}
          colorPicker={colorPicker}
          onChange={(labelFill, more) => set({ labelFill }, more)}
        />
      ) : null}
      <OpacityField />
      <ShadowField fill={draws.fill} />
    </InspectorSection>
  );
}

/** A fill that fades: the second colour, and while one is set the side
 *  it reaches. Taking the colour away takes the side with it. */
function GradientFields({
  colorPicker,
}: {
  colorPicker: React.ComponentType<ColorPickerProps> | undefined;
}): React.JSX.Element {
  const words = useEditorLabels();
  const { values } = useStyle();
  const set = useSetStyle();
  const sideId = React.useId();
  const gradient = (values.gradient ?? null) as Color | null | Mixed;
  const direction = values.gradientDirection;
  return (
    <>
      <ColourField
        field='gradient'
        label={words.gradient}
        unset={words.noGradient}
        value={gradient}
        colorPicker={colorPicker}
        onChange={(next, more) =>
          set(
            next === null
              ? { gradient: null, gradientDirection: null }
              : { gradient: next },
            more
          )
        }
      />
      {gradient !== null ? (
        <div className='grid gap-1' data-field='gradientDirection'>
          <span id={sideId} className='text-meta leading-snug text-ink-soft'>
            {words.gradientDirection}
          </span>
          <ToggleGroup
            type='single'
            aria-labelledby={sideId}
            value={direction === MIXED ? '' : (direction ?? 'bottom')}
            onValueChange={next => {
              if (next)
                set({
                  gradientDirection:
                    next === 'bottom' ? null : (next as GradientDirection),
                });
            }}
            className='w-full'
          >
            {GRADIENT_DIRECTIONS.map(d => (
              <ToggleGroupItem
                key={d}
                value={d}
                data-value={d}
                className='h-[30px] px-1.5 text-meta'
              >
                {words.gradientDirections[d]}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </div>
      ) : null}
    </>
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

/** Words read from the right start on the right. */
const RTL_FIRST =
  /^[^\p{L}]*[\p{Script=Arabic}\p{Script=Hebrew}\p{Script=Syriac}\p{Script=Thaana}\p{Script=Nko}]/u;

/** Where the selected nodes' labels sit, across and up and down: style
 *  fields like the rest, each change one undo step. A field left to the
 *  default reads as the default: centred and in the middle for a node, and
 *  for text elements, whose words start where they are read from, their
 *  reading side and the top. */
function TextAlign(): React.JSX.Element | null {
  const words = useEditorLabels();
  const { values } = useStyle();
  const set = useSetStyle();
  const id = `align-${React.useId()}`;
  // What the nodes are drawn with when they say nothing: `text` for text
  // elements read from the left, `text-rtl` from the right, else `box`.
  const kind = useRead(s => {
    const nodes = styleReach(s.doc, s.selection).flatMap(n => {
      const found = lookup(s.doc, n);
      return found?.kind === 'node' ? [found.el as DiagramNode] : [];
    });
    if (nodes.length === 0 || nodes.some(n => n.shape !== 'text')) return 'box';
    return nodes.every(n => RTL_FIRST.test(n.label ?? ''))
      ? 'text-rtl'
      : 'text';
  });
  if (!('align' in values)) return null;
  const byDefault = {
    align: kind === 'box' ? 'center' : kind === 'text' ? 'left' : 'right',
    valign: kind === 'box' ? 'middle' : 'top',
  } as const;
  const across =
    values.align === MIXED ? '' : (values.align ?? byDefault.align);
  const down =
    values.valign === MIXED ? '' : (values.valign ?? byDefault.valign);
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
                align:
                  next === byDefault.align
                    ? null
                    : (next as 'left' | 'center' | 'right'),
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
                valign:
                  next === byDefault.valign
                    ? null
                    : (next as 'top' | 'middle' | 'bottom'),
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
      {'italic' in values ? (
        <Toolbar
          aria-label={words.textLines}
          data-part='text-lines'
          className='h-auto min-h-0 gap-1 border-0 bg-transparent p-0'
        >
          {(['italic', 'underline', 'strikethrough'] as const).map(look => {
            const on = values[look] === true;
            return (
              <BarButton
                key={look}
                label={words[look]}
                pressed={on}
                onClick={() => set({ [look]: on ? null : true })}
                icon={
                  <span
                    aria-hidden
                    className={
                      look === 'italic'
                        ? 'italic'
                        : look === 'underline'
                          ? 'underline'
                          : 'line-through'
                    }
                  >
                    {look === 'italic' ? 'I' : look === 'underline' ? 'U' : 'S'}
                  </span>
                }
              />
            );
          })}
        </Toolbar>
      ) : null}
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

/** How a line may be drawn where it crosses a line drawn before it, in
 *  the order offered after the theme's own. */
const JUMPS: readonly EdgeJumps[] = ['arc', 'gap', 'none'];

/** How a line or an outline may be drawn, in the order offered. */
const PATTERNS = ['solid', 'dashed', 'dotted'] as const;

/** A short line drawn in `pattern`, for the pattern's button. */
function PatternGlyph({
  pattern,
}: {
  pattern: (typeof PATTERNS)[number];
}): React.JSX.Element {
  return (
    <svg
      aria-hidden='true'
      width={18}
      height={18}
      viewBox='0 0 20 20'
      fill='none'
      stroke='currentColor'
      strokeWidth={1.6}
      strokeLinecap={pattern === 'dotted' ? 'round' : 'butt'}
      strokeDasharray={
        pattern === 'dashed'
          ? '3 3'
          : pattern === 'dotted'
            ? '0 3.2'
            : undefined
      }
    >
      <path d={pattern === 'dashed' ? 'M2.5 10H17.5' : 'M3 10H17.5'} />
    </svg>
  );
}

/** The inspector's section for a line's routing and dash, and for the width of a line or an outline. */
export function LineSection(): React.JSX.Element | null {
  const words = useEditorLabels();
  const { values } = useStyle();
  const defaults = useStyleDefaults();
  const set = useSetStyle();
  const routingId = React.useId();
  const patternId = React.useId();
  const edges = 'fromHead' in values || 'routing' in values || 'dash' in values;
  // A weight is offered only where every selected shape draws an outline.
  const outlined = useDraws().outline;
  const weight = 'strokeWidth' in values && outlined;
  if (!edges && !weight) return null;
  const routing = values.routing;
  const dash = values.dash;
  const dashStyle = values.dashStyle;
  const pattern =
    dash === MIXED || (dash === true && dashStyle === MIXED)
      ? ''
      : dash !== true
        ? 'solid'
        : dashStyle === 'dotted'
          ? 'dotted'
          : 'dashed';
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
      {weight ? (
        <div className='grid grid-cols-2 items-end gap-2'>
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
        </div>
      ) : null}
      {'dash' in values ? (
        <div className='grid gap-1' data-field='dash'>
          <span id={patternId} className='text-meta leading-snug text-ink-soft'>
            {words.pattern}
          </span>
          <ToggleGroup
            type='single'
            aria-labelledby={patternId}
            value={pattern}
            onValueChange={next => {
              if (next === 'solid') set({ dash: null, dashStyle: null });
              else if (next === 'dashed') set({ dash: true, dashStyle: null });
              else if (next === 'dotted')
                set({ dash: true, dashStyle: 'dotted' });
            }}
            className='w-full'
          >
            {PATTERNS.map(p => (
              <ToggleGroupItem
                key={p}
                value={p}
                data-value={p}
                className='h-[30px] gap-1 px-1.5 text-meta'
              >
                <PatternGlyph pattern={p} />
                {words.patterns[p]}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        </div>
      ) : null}
      {/* A sequence diagram's messages never jump. */}
      {'jumps' in values && !('messageType' in values) ? (
        <ChoiceField
          field='jumps'
          label={words.lineJumps}
          value={values.jumps as EdgeJumps | null | Mixed}
          byDefault={words.byDefault}
          options={JUMPS.map(j => ({ value: j, label: words.jumpStyles[j] }))}
          onChange={jumps => set({ jumps })}
        />
      ) : null}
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

/** How many other visible lines have an end written on the same point as
 *  the `end` of line `id` (a stated place or a named port), and the first
 *  way the first of them differs, as `count` and the reason's code joined
 *  by a line break, so the store's reads compare. */
function onPoint(
  doc: Parameters<typeof unlikeEnds>[0],
  id: Id,
  end: 'from' | 'to'
): string {
  const found = lookup(doc, id);
  if (found?.kind !== 'edge') return '0\n';
  const mine = { edge: found.el, end };
  const node = found.el[end];
  const port = end === 'from' ? found.el.fromPort : found.el.toPort;
  const at = end === 'from' ? found.el.fromAt : found.el.toAt;
  if (port === undefined || (isSide(port) && at === undefined)) return '0\n';
  let count = 0;
  let reason = '';
  for (const e of doc.edges)
    for (const other of ['from', 'to'] as const)
      if (
        e.id !== id &&
        !e.hidden &&
        e[other] === node &&
        (other === 'from' ? e.fromPort : e.toPort) === port &&
        (other === 'from' ? e.fromAt : e.toAt) === at
      ) {
        if (count++ === 0)
          reason = unlikeEnds(doc, mine, { edge: e, end: other }) ?? '';
      }
  return `${count}\n${reason}`;
}

/** One quiet line under an end that shares its point with other lines:
 *  how many it merges with, with a Separate button when that would do
 *  something, or how many it only shares the point with and why it does
 *  not merge with them. Nothing for an end alone. */
function EndState({
  id,
  end,
  mergedWith,
}: {
  id: Id;
  end: 'from' | 'to';
  mergedWith: number;
}): React.JSX.Element | null {
  const words = useEditorLabels();
  const engine = useLabels();
  const point = useRead(s => onPoint(s.doc, id, end));
  const separate = useCommand('separateEnds', { ids: [id], end });
  const [count, code] = point.split('\n') as [string, string];
  if (mergedWith === 0 && count === '0') return null;
  return (
    <div
      data-field={end === 'from' ? 'fromMerge' : 'toMerge'}
      data-merged={mergedWith > 0 || undefined}
      className='flex items-center justify-between gap-2'
    >
      <span className='text-meta leading-snug text-ink-soft'>
        {mergedWith > 0
          ? words.endMerged(mergedWith)
          : words.endOnPoint(
              Number(count),
              code
                ? engine.mergeReasons[code as keyof typeof engine.mergeReasons]
                : undefined
            )}
      </span>
      {mergedWith > 0 && separate.enabled ? (
        <Toolbar
          aria-label={words.separateEnd}
          className='h-auto min-h-0 border-0 bg-transparent p-0'
        >
          <BarButton
            data-command='separateEnds'
            label={words.separateEnd}
            onClick={() => separate.run()}
          >
            {words.separateEnd}
          </BarButton>
        </Toolbar>
      ) : null}
    </div>
  );
}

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
  // A message's ends have no side to set and it has no bends.
  if (!ends.from.sided && !ends.to.sided && ends.bends === 0) return null;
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
                <EndState
                  id={ends.id as Id}
                  end={end}
                  mergedWith={value.mergedWith}
                />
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
