import type * as React from 'react';
import * as Icons from '@/components/icons';
import type { Copy } from './copy';
import { Section } from './section';

// Every icon module but the frame they share, with its name as a person
// would write it: `UndoIcon` is `undo`.
const ALL = Object.entries(Icons)
  .filter(([name]) => name !== 'Icon')
  .map(([name, Component]) => ({
    name: name
      .replace(/Icon$/, '')
      .replace(/[A-Z]/g, (c, i: number) => (i ? '-' : '') + c.toLowerCase()),
    Component: Component as (props: Icons.IconProps) => React.JSX.Element,
  }));

/** The icon set on one grid, as drawn. */
export function IconsSection({ t }: { t: Copy }): React.JSX.Element {
  return (
    <Section id='icons' title={t.icons.title} intro={t.icons.intro}>
      <ul className='m-0 grid list-none grid-cols-[repeat(auto-fill,minmax(96px,1fr))] border-s border-t border-rule p-0'>
        {ALL.map(({ name, Component }) => (
          <li
            key={name}
            className='grid justify-items-center gap-2 border-e border-b border-rule px-2 pt-4 pb-2.5'
          >
            <Component />
            <code className='text-[11.5px] text-ink-soft' dir='ltr'>
              {name}
            </code>
          </li>
        ))}
      </ul>
    </Section>
  );
}
