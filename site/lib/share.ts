/** The file name of a docs page's share image, from its slug. */
export function shareName(slug: string[] | undefined): string {
  return `${['docs', ...(slug ?? [])].join('-')}.png`;
}

/** A docs page that moved, kept at its old address so links to it still
 *  lead somewhere. */
export interface MovedPage {
  from: string;
  to: string;
  /** The title of the page it moved to. */
  title: string;
  /** Its share image's file name. */
  share: string;
  /** The roadmap columns whose items the old page held: each item keeps
   *  an anchor of its id there, leading to it on the board. */
  columns: string[];
}

/** The pages that moved: Coming soon and Known limits are columns of the
 *  roadmap now. */
export const MOVED_PAGES: MovedPage[] = [
  {
    from: '/docs/coming-soon',
    to: '/docs/roadmap#planned',
    title: 'Roadmap',
    share: 'docs-coming-soon.png',
    columns: ['next', 'planned', 'considered'],
  },
  {
    from: '/docs/known-limits',
    to: '/docs/roadmap#known-limits',
    title: 'Roadmap',
    share: 'docs-known-limits.png',
    columns: ['limit'],
  },
];
