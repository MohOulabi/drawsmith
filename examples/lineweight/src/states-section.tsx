import type * as React from 'react';
import { CheckIcon } from '@/components/icons/check';
import { ExportIcon } from '@/components/icons/export';
import { GridIcon } from '@/components/icons/grid';
import { UndoIcon } from '@/components/icons/undo';
import {
  PIGMENT_NAMES,
  PIGMENT_NAMES_AR,
  SwatchPicker,
} from '@/components/swatch-picker';
import { BreadcrumbLink } from '@/components/ui/breadcrumb';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Kbd } from '@/components/ui/kbd';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { Select, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Slider } from '@/components/ui/slider';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Toggle } from '@/components/ui/toggle';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import type { Copy, Lang } from './copy';
import { Section } from './section';

/** A state the gallery draws a control in. */
type State = 'rest' | 'hover' | 'focus' | 'pressed' | 'disabled';

const STATES: State[] = ['rest', 'hover', 'focus', 'pressed', 'disabled'];

/** The attributes that draw a control in a state; see gallery.css. */
function force(state: State): Record<string, string | boolean> {
  if (state === 'hover') return { 'data-hover': '' };
  if (state === 'focus') return { 'data-focus-visible': '' };
  if (state === 'pressed') return { 'data-active': '' };
  if (state === 'disabled') return { disabled: true };
  return {};
}

interface Row {
  name: string;
  /** The control in a state, or null where the state does not apply. */
  draw: (state: State) => React.ReactNode;
}

/** Every control in every state, one row each. */
export function StatesSection({
  t,
  lang,
}: {
  t: Copy;
  lang: Lang;
}): React.JSX.Element {
  const names = lang === 'ar' ? PIGMENT_NAMES_AR : PIGMENT_NAMES;
  const rows: Row[] = [
    {
      name: t.parts.primary,
      draw: s => (
        <Button {...force(s)}>
          <CheckIcon />
          {t.accept}
        </Button>
      ),
    },
    {
      name: t.parts.plain,
      draw: s => (
        <Button variant='plain' {...force(s)}>
          {t.revert}
        </Button>
      ),
    },
    {
      name: t.parts.ghost,
      draw: s => (
        <Button variant='ghost' size='sm' {...force(s)}>
          <ExportIcon />
          {t.export}
        </Button>
      ),
    },
    {
      name: t.parts.iconButton,
      draw: s => (
        <Button variant='ghost' size='icon' aria-label={t.undo} {...force(s)}>
          <UndoIcon />
        </Button>
      ),
    },
    {
      name: t.parts.toggle,
      draw: s => (
        <Toggle
          size='icon'
          aria-label={t.snap}
          {...force(s === 'pressed' ? 'rest' : s)}
          pressed={s === 'pressed'}
        >
          <GridIcon />
        </Toggle>
      ),
    },
    {
      name: t.parts.toggleGroup,
      draw: s => (
        <ToggleGroup
          type='single'
          value={s === 'pressed' ? 'right' : 'left'}
          aria-label={t.shape}
          disabled={s === 'disabled'}
        >
          <ToggleGroupItem value='left'>{t.left}</ToggleGroupItem>
          <ToggleGroupItem
            value='centre'
            {...force(s === 'disabled' || s === 'pressed' ? 'rest' : s)}
          >
            {t.centre}
          </ToggleGroupItem>
          <ToggleGroupItem value='right'>{t.right}</ToggleGroupItem>
        </ToggleGroup>
      ),
    },
    {
      name: t.parts.tabs,
      draw: s => (
        <Tabs value={s === 'pressed' ? 'theme' : 'engine'}>
          <TabsList aria-label={t.parts.tabs}>
            <TabsTrigger value='engine' disabled={s === 'disabled'}>
              {t.engine}
            </TabsTrigger>
            <TabsTrigger
              value='theme'
              disabled={s === 'disabled'}
              {...force(s === 'disabled' || s === 'pressed' ? 'rest' : s)}
            >
              {t.themeTab}
            </TabsTrigger>
          </TabsList>
          <TabsContent value='engine' className='sr-only' tabIndex={-1}>
            {t.engine}
          </TabsContent>
          <TabsContent value='theme' className='sr-only' tabIndex={-1}>
            {t.themeTab}
          </TabsContent>
        </Tabs>
      ),
    },
    {
      name: t.parts.input,
      draw: s => (
        <span className='grid w-full max-w-44 gap-1'>
          <Input
            aria-label={t.label}
            defaultValue={t.labelValue}
            {...(s === 'pressed'
              ? { 'aria-invalid': true }
              : s === 'focus'
                ? { 'data-focus-visible': '' }
                : force(s))}
          />
          {s === 'pressed' ? (
            <span className='text-meta text-ink-soft'>{t.states.toFix}</span>
          ) : null}
        </span>
      ),
    },
    {
      name: t.parts.select,
      draw: s =>
        s === 'pressed' ? null : (
          <Select defaultValue='LR' disabled={s === 'disabled'}>
            <SelectTrigger
              aria-label={t.direction}
              className='max-w-44'
              {...(s === 'disabled' ? {} : force(s))}
            >
              <SelectValue>{t.directions.LR}</SelectValue>
            </SelectTrigger>
          </Select>
        ),
    },
    {
      name: t.parts.radio,
      draw: s => (
        <RadioGroup
          value={s === 'pressed' ? 'b' : 'a'}
          aria-label={t.parts.radio}
          disabled={s === 'disabled'}
          className='flex gap-3'
        >
          <RadioGroupItem value='a' aria-label='A' />
          <RadioGroupItem
            value='b'
            aria-label='B'
            {...force(s === 'disabled' || s === 'pressed' ? 'rest' : s)}
          />
        </RadioGroup>
      ),
    },
    {
      name: t.parts.slider,
      draw: s =>
        s === 'pressed' ? null : (
          <Slider
            className='max-w-40'
            defaultValue={[1.4]}
            min={0.5}
            max={3}
            step={0.1}
            disabled={s === 'disabled'}
            thumbLabels={[t.stroke]}
            thumbProps={s === 'disabled' ? {} : force(s)}
          />
        ),
    },
    {
      name: t.parts.swatches,
      draw: s => (
        <SwatchPicker
          aria-label={t.colourName}
          names={names}
          className='max-w-44'
          pigments={['slate', 'rose', 'amber', 'teal']}
          defaultValue={s === 'pressed' ? 'teal' : 'rose'}
          disabled={s === 'disabled'}
          swatchProps={
            s === 'disabled' || s === 'pressed' ? {} : { amber: force(s) }
          }
        />
      ),
    },
    {
      name: t.parts.link,
      draw: s =>
        s === 'pressed' || s === 'disabled' ? null : (
          <BreadcrumbLink href='#states' {...force(s)}>
            {t.breadcrumbStart}
          </BreadcrumbLink>
        ),
    },
    {
      name: t.parts.kbd,
      draw: s => (s === 'rest' ? <Kbd>⌘K</Kbd> : null),
    },
  ];

  const heads: Record<State, string> = {
    rest: t.states.rest,
    hover: t.states.hover,
    focus: t.states.focus,
    pressed: t.states.pressed,
    disabled: t.states.disabled,
  };

  return (
    <Section id='states' title={t.states.title} intro={t.states.intro}>
      <div className='overflow-x-auto'>
        <table className='w-full min-w-[1000px] table-fixed border-collapse text-ui'>
          <thead>
            <tr className='border-b-(length:--lw-stroke-line) border-ink'>
              <th
                scope='col'
                className='w-36 py-2 pe-4 text-start text-meta font-semibold text-ink-soft'
              >
                {t.states.part}
              </th>
              {STATES.map(state => (
                <th
                  key={state}
                  scope='col'
                  className='py-2 pe-4 text-start text-meta font-semibold text-ink-soft'
                >
                  {heads[state]}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map(row => (
              <tr key={row.name} className='border-b border-rule'>
                <th
                  scope='row'
                  className='py-4 pe-4 text-start align-middle text-ui font-medium'
                >
                  {row.name}
                </th>
                {STATES.map(state => (
                  <td key={state} className='py-4 pe-4 align-middle'>
                    {row.draw(state) ?? (
                      <span className='text-ink-soft' aria-hidden='true'>
                        –
                      </span>
                    )}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Section>
  );
}
