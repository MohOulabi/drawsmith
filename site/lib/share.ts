/** The file name of a docs page's share image, from its slug. */
export function shareName(slug: string[] | undefined): string {
  return `${['docs', ...(slug ?? [])].join('-')}.png`;
}
