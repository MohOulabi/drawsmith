import type { HexColor } from '@drawsmith/core';
import * as React from 'react';
import {
  COLOUR_PICKER_LABELS,
  COLOUR_PICKER_LABELS_AR,
  ColourPicker,
} from '@/components/colour-picker';
import type { Copy, Lang } from './copy';
import { Caption, Section } from './section';

/** The colour picker: one to use, with the changes it reports counted as
 *  a host would count undo steps, a grey, and one disabled. */
export function PickerSection({
  t,
  lang,
}: {
  t: Copy;
  lang: Lang;
}): React.JSX.Element {
  const labels = lang === 'ar' ? COLOUR_PICKER_LABELS_AR : COLOUR_PICKER_LABELS;
  const [colour, setColour] = React.useState<HexColor>('#387e7e');
  const [steps, setSteps] = React.useState(0);
  const [grey, setGrey] = React.useState<HexColor>('#8a8a8a');
  return (
    <Section id='picker' title={t.picker.title} intro={t.picker.intro}>
      <div className='grid gap-x-10 gap-y-8 sm:grid-cols-2 lg:grid-cols-3'>
        <figure className='m-0 grid content-start gap-3'>
          <ColourPicker
            id='try-picker'
            aria-label={t.picker.live}
            labels={labels}
            value={colour}
            onValueChange={(next, continued) => {
              setColour(next);
              if (!continued) setSteps(n => n + 1);
            }}
            className='max-w-64'
          />
          <Caption>
            {t.picker.live} · <span dir='ltr'>{colour}</span> ·{' '}
            <output id='try-picker-steps' data-count={steps}>
              {t.picker.changes(steps)}
            </output>
          </Caption>
        </figure>
        <figure className='m-0 grid content-start gap-3'>
          <ColourPicker
            aria-label={t.picker.grey}
            labels={labels}
            value={grey}
            onValueChange={setGrey}
            className='max-w-64'
          />
          <Caption>{t.picker.grey}</Caption>
        </figure>
        <figure className='m-0 grid content-start gap-3'>
          <ColourPicker
            aria-label={t.picker.disabled}
            labels={labels}
            value='#a03e46'
            onValueChange={() => {}}
            disabled
            className='max-w-64'
          />
          <Caption>{t.picker.disabled}</Caption>
        </figure>
      </div>
    </Section>
  );
}
