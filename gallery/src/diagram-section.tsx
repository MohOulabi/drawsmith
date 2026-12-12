import { Diagram } from '@drawsmith/react';
import type * as React from 'react';
import { LINEWEIGHT_THEME } from '@/lib/lineweight-theme';
import type { Copy, Lang } from './copy';
import { Section } from './section';

/** One real diagram, drawn by the engine in the system's theme. */
export function DiagramSection({
  t,
  lang,
}: {
  t: Copy;
  lang: Lang;
}): React.JSX.Element {
  return (
    <Section id='diagram' title={t.diagram.title} intro={t.diagram.intro}>
      <div
        id='diagram-stage'
        className='border border-rule-strong bg-ground-raised p-4'
      >
        <Diagram
          key={lang}
          source={t.diagram.source}
          theme={LINEWEIGHT_THEME}
          streaming={false}
        />
      </div>
    </Section>
  );
}
