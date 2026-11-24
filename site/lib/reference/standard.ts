/*
 * The sections of the docs rebuilt to the docs' standard: every guide page
 * with its parts in order, every name it uses introduced and linked, every
 * example opening on code, and the section's reference complete. The
 * site's check holds these sections to it, so the next section is added by
 * a line here.
 */

/** Each rebuilt section, by its folder under `content/docs`, with the
 *  entries its reference must cover whole. */
export const REBUILT_SECTIONS: readonly {
  folder: string;
  entries: readonly string[];
}[] = [
  {
    folder: 'packages/react',
    entries: ['@drawsmith/react', '@drawsmith/react/server'],
  },
];

/** Whether a page's address is in a rebuilt section. */
export function isRebuilt(page: string): boolean {
  return REBUILT_SECTIONS.some(
    s => page === `/docs/${s.folder}` || page.startsWith(`/docs/${s.folder}/`)
  );
}

/** The parts of a guide page after its opening and its first result, in
 *  the order they come. A page marks where each starts with `<Part>`. */
export const GUIDE_PARTS = [
  { id: 'steps', title: 'Step by step' },
  { id: 'names', title: 'Every name, typed' },
  { id: 'cases', title: 'The cases you meet next' },
  { id: 'how', title: 'How it works' },
  { id: 'limits', title: 'What it does not do' },
  { id: 'next', title: 'Where to go next' },
] as const;

/** One of the parts. */
export type GuidePart = (typeof GUIDE_PARTS)[number]['id'];
