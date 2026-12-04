import { docsNav, type NavArea, type NavSection, navPackages } from '../nav';
import { SITE } from '../site';
import type { DocsPage } from '../source';
import { markdownUrl } from './address';
import { markdownBody, markdownPages } from './page';

/*
 * The llms files, made from the site's own navigation, so a page lands in
 * them by being in the sidebar and an area keeps its own name when it is
 * renamed:
 *
 * - `/llms.txt`: a title, a summary, then a section for each of the four
 *   areas, Learn, Guides, Reference and Examples, with a heading for each
 *   group of its sidebar and one line per page, every link to the page's
 *   Markdown (the examples link to their pages, which have none);
 * - `/llms-full.txt`: every page's Markdown in one file, in the same order,
 *   but the reference's, which is a whole file of its own;
 * - `/docs/reference/<package>/llms.txt`: the same index with only one
 *   package's pages.
 *
 * Planned pages are not listed: they are not written yet. A page that is
 * in no area is listed once at the end, under "More".
 */

/** A group of an area's sidebar, as pages. */
interface PageSection {
  title?: string;
  pages: DocsPage[];
}

/** An area's pages in the sidebar's groups. */
interface PageGroup {
  title: string;
  sections: PageSection[];
  /** The area the pages are in, none for those outside every area. */
  area?: NavArea['id'];
}

/**
 * Areas whose pages are kept out of `/llms-full.txt` and put in a whole
 * file of their own at the area's address, `/docs/reference/llms-full.txt`:
 * the reference, which is made from every public name and would make the
 * one file too large to hand an assistant.
 */
export const APART: readonly NavArea['id'][] = ['reference'];

/** The address of an area's own folder, `/docs/reference`. */
function areaUrl(area: NavArea): string {
  return `/docs/${area.id}`;
}

/** The address of the whole file of an area kept apart, in the area's
 *  own folder: `/docs/reference/llms-full.txt`. */
export function areaFullUrl(area: NavArea): string {
  return `${areaUrl(area)}/llms-full.txt`;
}

/** The areas kept apart, as the navigation has them. */
export function apartAreas(): NavArea[] {
  return docsNav().filter(a => APART.includes(a.id));
}

/** The page at an address, among those with a Markdown version. */
function pageMap(): Map<string, DocsPage> {
  return new Map(markdownPages().map(p => [p.url, p]));
}

/** A group's pages, in its order, the planned ones left out. */
function sectionPages(
  section: NavSection,
  pages: Map<string, DocsPage>
): DocsPage[] {
  const out: DocsPage[] = [];
  for (const item of section.items) {
    const page = pages.get(item.url);
    if (!item.soon && page && !out.includes(page)) out.push(page);
  }
  return out;
}

/** Every page in groups, in the sidebar's order, each page once: each
 *  area with its sidebar's groups, then what no area holds. */
export function pageGroups(areas: NavArea[] = docsNav()): PageGroup[] {
  const pages = pageMap();
  const seen = new Set<string>();
  const groups: PageGroup[] = [];
  for (const area of areas) {
    const sections = area.sections
      .map(section => ({
        ...(section.title ? { title: section.title } : {}),
        pages: sectionPages(section, pages).filter(p => {
          if (seen.has(p.url)) return false;
          seen.add(p.url);
          return true;
        }),
      }))
      .filter(s => s.pages.length);
    if (sections.length)
      groups.push({ title: area.title, sections, area: area.id });
  }
  const rest = [...pages.values()].filter(p => !seen.has(p.url));
  if (rest.length) groups.push({ title: 'More', sections: [{ pages: rest }] });
  return groups;
}

/** The pages of a group of areas, in order. */
function pagesOf(group: PageGroup): DocsPage[] {
  return group.sections.flatMap(s => s.pages);
}

/** The gallery's examples, as the Examples area lists them: a line for
 *  each, to its page. */
function exampleLines(area: NavArea): string {
  return area.sections
    .filter(s => s.title)
    .map(
      s =>
        `### ${s.title}\n\n${s.items.map(i => `- [${i.name}](${SITE.url}${i.url})`).join('\n')}`
    )
    .join('\n\n');
}

/** A page as one line of an index. */
function line(page: DocsPage): string {
  const about = page.data.description ? `: ${page.data.description}` : '';
  return `- [${page.data.title}](${SITE.url}${markdownUrl(page.url)})${about}`;
}

/** A package's group of the reference. */
type NavPackage = ReturnType<typeof navPackages>[number];

/** The address of a package's own index, in its reference folder. */
export function packageIndexUrl(pkg: NavPackage): string {
  return `${pkg.url}/llms.txt`;
}

export { navPackages };

/** The site's index of every page. */
export function llmsIndex(): string {
  const areas = docsNav();
  const packages = navPackages();
  const ai = markdownPages().find(p => p.url === '/docs/learn/ai');
  const examples = areas.find(a => a.id === 'examples');
  return `${[
    `# ${SITE.name}`,
    `> ${SITE.description}`,
    [
      'Every docs page has a Markdown version at its own address with `.md` added, and every link below to a docs page goes to one.',
      'Examples there are whole files, each under the name it has in an app, so they can be copied as they are.',
      `Everything in one file: ${SITE.url}/llms-full.txt${apartAreas()
        .map(
          a =>
            `, and the ${a.title.toLowerCase()} in a file of its own: ${SITE.url}${areaFullUrl(a)}`
        )
        .join('')}.`,
      ...(ai
        ? [
            `How to use these docs with an assistant, and rules that prevent the usual mistakes: [${ai.data.title}](${SITE.url}${markdownUrl(ai.url)}).`,
          ]
        : []),
    ].join(' '),
    ...(packages.length
      ? [
          `One index per package: ${packages
            .map(p => `[${p.title}](${SITE.url}${packageIndexUrl(p)})`)
            .join(', ')}.`,
        ]
      : []),
    ...pageGroups(areas).map(
      g =>
        `## ${g.title}\n\n${g.sections
          .map(s =>
            [
              ...(s.title ? [`### ${s.title}`] : []),
              s.pages.map(line).join('\n'),
            ].join('\n\n')
          )
          .join('\n\n')}`
    ),
    ...(examples
      ? [
          `## ${examples.title}\n\nEach example runs on its own page, with every file it needs: ${SITE.url}${examples.url}.\n\n${exampleLines(examples)}`,
        ]
      : []),
  ].join('\n\n')}\n`;
}

/** One package's index: only its pages. */
export function packageIndex(pkg: NavPackage): string {
  const pages = sectionPages(pkg, pageMap());
  const overview = pages[0];
  return `${[
    `# ${pkg.title}`,
    ...(overview?.data.description ? [`> ${overview.data.description}`] : []),
    `The ${pkg.title} pages of the ${SITE.name} reference, each a link to its Markdown. Every page of the docs: ${SITE.url}/llms.txt.`,
    `## Pages\n\n${pages.map(line).join('\n')}`,
  ].join('\n\n')}\n`;
}

/** Every page's Markdown in one file, in the index's order: every page
 *  but those of the areas kept apart, or, given one of those, its pages
 *  alone. */
export async function llmsFull(area?: NavArea): Promise<string> {
  const groups = pageGroups().filter(g =>
    area ? g.area === area.id : !(g.area && APART.includes(g.area))
  );
  const apart = apartAreas();
  const intro = area
    ? `# ${SITE.name}: ${area.title.toLowerCase()}\n\n> Every page of the ${area.title.toLowerCase()} of the ${SITE.name} docs in one file.\n\nEach page below starts with its title as a heading of the first level and its address. The other pages are in ${SITE.url}/llms-full.txt, and the index of every page is ${SITE.url}/llms.txt.`
    : `# ${SITE.name}: every docs page\n\n> ${SITE.description}\n\nEach page below starts with its title as a heading of the first level and its address. The index of pages is ${SITE.url}/llms.txt.${apart.map(a => ` The ${a.title.toLowerCase()} is in a file of its own: ${SITE.url}${areaFullUrl(a)}.`).join('')}`;
  const parts: string[] = [intro];
  for (const group of groups)
    for (const page of pagesOf(group)) {
      const text = await markdownBody(page);
      // The address goes under the page's title.
      parts.push(
        text.replace(
          /^# .*\n/,
          title =>
            `${title}\nAddress: ${SITE.url}${page.url} (Markdown: ${SITE.url}${markdownUrl(page.url)})\n`
        )
      );
    }
  return `${parts.join('\n\n---\n\n').trim()}\n`;
}
