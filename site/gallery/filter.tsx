'use client';

import { useEffect, useState } from 'react';

/**
 * The gallery's filter: a toggle per group, and All. It shows only the
 * chosen group's section. Without scripts it is not drawn, and every
 * group stays on the page under its heading.
 */
export function GalleryFilter({
  groups,
}: {
  groups: readonly { id: string; title: string }[];
}) {
  const [ready, setReady] = useState(false);
  const [chosen, setChosen] = useState<string | null>(null);
  useEffect(() => setReady(true), []);
  useEffect(() => {
    for (const section of document.querySelectorAll<HTMLElement>(
      '[data-gallery-group]'
    ))
      section.hidden =
        chosen !== null && section.dataset.galleryGroup !== chosen;
  }, [chosen]);
  if (!ready) return null;
  return (
    <fieldset className='gallery-filter'>
      <legend className='sr-only'>Show examples of</legend>
      <button
        type='button'
        aria-pressed={chosen === null}
        onClick={() => setChosen(null)}
      >
        All
      </button>
      {groups.map(group => (
        <button
          key={group.id}
          type='button'
          aria-pressed={chosen === group.id}
          onClick={() => setChosen(group.id)}
        >
          {group.title}
        </button>
      ))}
    </fieldset>
  );
}
