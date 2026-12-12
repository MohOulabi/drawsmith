import type * as React from 'react';
import {
  PIGMENT_NAMES,
  PIGMENT_NAMES_AR,
  PIGMENTS,
} from '@/components/swatch-picker';
import type { Copy, Lang } from './copy';
import { Caption, Section } from './section';

type ColourToken = keyof Copy['colour']['jobs'];

const GROUPS: [keyof Copy['colour']['groups'], ColourToken[]][] = [
  ['ground', ['ground', 'ground-raised', 'ground-sunk', 'ground-float']],
  ['ruleInk', ['rule', 'rule-strong', 'ink', 'ink-soft']],
  ['generated', ['generated', 'generated-ink', 'generated-fill']],
  ['hand', ['hand', 'hand-ink', 'hand-wash']],
];

// The pigment variable for each palette key.
const PIGMENT_VAR: Record<string, string> = {
  slate: 'graphite',
  rose: 'madder',
  amber: 'ochre',
  emerald: 'terre-verte',
  teal: 'verdigris',
  sky: 'woad',
  indigo: 'iron-gall',
  violet: 'folium',
};

/** The tokens as swatches and scales: colour, pigments, line weights,
 *  roundness, space and type. */
export function TokensSections({
  t,
  lang,
}: {
  t: Copy;
  lang: Lang;
}): React.JSX.Element {
  const ar = lang === 'ar';
  return (
    <>
      <Section id='colour' title={t.colour.title} intro={t.colour.intro}>
        <div className='grid gap-x-10 gap-y-8 md:grid-cols-2'>
          {GROUPS.map(([group, tokens]) => (
            <div key={group}>
              <h3 className='border-b-(length:--lw-stroke-line) border-ink pb-1.5 text-meta font-semibold'>
                {t.colour.groups[group]}
              </h3>
              <ul className='m-0 list-none p-0'>
                {tokens.map(token => (
                  <li
                    key={token}
                    className='grid grid-cols-[44px_minmax(0,11rem)_minmax(0,1fr)] items-center gap-3 border-b border-rule py-2'
                  >
                    <span
                      className='h-6 rounded-soft border border-rule'
                      style={{ background: `var(--lw-${token})` }}
                    />
                    <code className='truncate text-[12.5px]' dir='ltr'>
                      --lw-{token}
                    </code>
                    <span className='text-ui text-ink-soft'>
                      {t.colour.jobs[token]}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
        <h3 className='mt-12 text-body font-semibold'>{t.colour.pigments}</h3>
        <p className='mt-1 mb-4 max-w-[68ch] text-ui text-ink-soft'>
          {t.colour.pigmentsIntro}
        </p>
        <ul className='m-0 grid list-none grid-cols-2 gap-3 p-0 sm:grid-cols-4 lg:grid-cols-8'>
          {PIGMENTS.map(key => (
            <li key={key} className='grid gap-1.5'>
              <span
                className='h-12 rounded-soft border border-rule'
                style={{ background: `var(--lw-pigment-${PIGMENT_VAR[key]})` }}
              />
              <span className='text-ui font-semibold leading-tight'>
                {(ar ? PIGMENT_NAMES_AR : PIGMENT_NAMES)[key]}
              </span>
              <code className='text-[12px] text-ink-soft' dir='ltr'>
                {key}
              </code>
            </li>
          ))}
        </ul>
      </Section>

      <Section id='weight' title={t.weight.title} intro={t.weight.intro}>
        <ul className='m-0 grid list-none gap-0 p-0'>
          {(
            [
              ['hair', '1', t.weight.hair, 'border-t border-ink'],
              [
                'line',
                '1.4',
                t.weight.line,
                'border-t-(length:--lw-stroke-line) border-ink',
              ],
              [
                'hand',
                '2',
                t.weight.hand,
                'border-t-(length:--lw-stroke-hand) border-hand',
              ],
            ] as const
          ).map(([name, px, job, line]) => (
            <li
              key={name}
              className='grid grid-cols-[8rem_minmax(0,1fr)] items-center gap-x-6 gap-y-1 border-b border-rule py-4 md:grid-cols-[8rem_minmax(0,1fr)_minmax(0,1.4fr)]'
            >
              <span className='grid'>
                <span className='text-ui font-semibold'>
                  {name} · {px}
                </span>
                <code className='text-[12px] text-ink-soft' dir='ltr'>
                  --lw-stroke-{name}
                </code>
              </span>
              <span aria-hidden='true' className={line} />
              <span className='col-span-2 text-ui text-ink-soft md:col-span-1'>
                {job}
              </span>
            </li>
          ))}
        </ul>
      </Section>

      <Section id='radius' title={t.radius.title} intro={t.radius.intro}>
        <ul className='m-0 grid list-none grid-cols-2 gap-6 p-0 md:grid-cols-4'>
          {(
            [
              ['none', '0', 'rounded-none', t.radius.none],
              ['soft', '2', 'rounded-soft', t.radius.soft],
              ['round', '10', 'rounded-round', t.radius.round],
              ['pill', 'h/2', 'rounded-full', t.radius.pill],
            ] as const
          ).map(([name, value, cls, job]) => (
            <li key={name} className='grid content-start gap-2'>
              <span
                className={`h-16 border-(length:--lw-stroke-line) border-ink bg-ground-raised ${cls}`}
              />
              <span className='text-ui font-semibold'>
                {name} · {value}
              </span>
              <Caption>{job}</Caption>
            </li>
          ))}
        </ul>
      </Section>

      <Section id='space' title={t.space.title} intro={t.space.intro}>
        <ul className='m-0 flex list-none flex-wrap items-end gap-x-6 gap-y-4 p-0'>
          {[1, 2, 3, 4, 5, 6, 7, 8, 9].map(step => (
            <li key={step} className='grid justify-items-start gap-1.5'>
              <span
                className='h-3 bg-ink'
                style={{ width: `var(--lw-space-${step})` }}
              />
              <code className='text-[12px] text-ink-soft' dir='ltr'>
                {step} · {[4, 8, 12, 16, 24, 32, 48, 64, 96][step - 1]}
              </code>
            </li>
          ))}
        </ul>
      </Section>

      <Section id='type' title={t.type.title} intro={t.type.intro}>
        <ul className='m-0 grid list-none p-0'>
          {(
            [
              ['h1', 'text-h1 font-semibold leading-tight', '40'],
              ['h2', 'text-h2 font-semibold', '28'],
              ['h3', 'text-h3 font-semibold', '20'],
              ['lead', 'text-lead', '19'],
              ['body', 'text-body', '16'],
              ['ui', 'text-ui', '14'],
              ['meta', 'text-meta', '13'],
            ] as const
          ).map(([name, cls, px]) => (
            <li
              key={name}
              className='grid grid-cols-[6rem_minmax(0,1fr)] items-baseline gap-6 border-b border-rule py-3'
            >
              <code className='text-[12px] text-ink-soft' dir='ltr'>
                {name} · {px}
              </code>
              <span className={`${cls} truncate`}>{t.type.sample}</span>
            </li>
          ))}
          <li className='grid grid-cols-[6rem_minmax(0,1fr)] items-baseline gap-6 border-b border-rule py-3'>
            <code className='text-[12px] text-ink-soft' dir='ltr'>
              code · 14
            </code>
            <code className='text-ui' dir='ltr'>
              {t.type.code}
            </code>
          </li>
        </ul>
      </Section>
    </>
  );
}
