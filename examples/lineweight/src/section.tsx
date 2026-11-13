import type * as React from 'react';

/** A section of the gallery: a heading, a sentence, and what it shows. */
export function Section({
  id,
  title,
  intro,
  children,
}: {
  id: string;
  title: string;
  intro: string;
  children: React.ReactNode;
}): React.JSX.Element {
  return (
    <section aria-labelledby={`${id}-title`} className='mt-20 first:mt-0'>
      <h2
        id={`${id}-title`}
        className='text-h2 font-semibold tracking-[-0.01em] text-ink'
      >
        {title}
      </h2>
      <p className='mt-2 mb-8 max-w-[68ch] text-body text-ink-soft'>{intro}</p>
      {children}
    </section>
  );
}

/** A small caption under a specimen. */
export function Caption({
  children,
}: {
  children: React.ReactNode;
}): React.JSX.Element {
  return <span className='text-meta text-ink-soft'>{children}</span>;
}
