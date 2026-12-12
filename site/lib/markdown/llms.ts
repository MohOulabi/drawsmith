import { docsNav, type NavArea, type NavSection, navPackages } from '../nav';
import { SITE } from '../site';
import type { DocsPage } from '../source';
import { markdownUrl } from './address';

import {
  type PartFile,
  type PartGroup,
  type PartPage,
  partFiles,
  sizeWords,
  slugOf,
  type WholeFile,
  wholeFile,
} from './llms-parts';
import { markdownBody, markdownPages } from './page';

/*
 * The llms files, made from the site's own navigation, so a page lands in
 * them by being in the sidebar and an area keeps its own name when it is
 * renamed:
 *
 * - `/llms.txt`: a title, a summary, the one file of every page, the
 *   files of whole pages with a line
 *   on what each holds, then a section for each of the four areas, Learn,
 *   Guides, Reference and Examples, with a heading for each group of its
 *   sidebar and one line per page, every link to the page's Markdown (the
 *   examples link to their pages, which have none);
 * - `/llms-full.txt`: every page in one file, in the sidebar's order,
 *   each page whole, made by `wholeFile` in `llms-parts.ts`;
 * - `/llms/<name>.txt`: the pages of one part of the docs in one file
 *   (Learn, each group of Guides, each package of the reference), made
 *   small enough to hand an assistant whole by `llms-parts.ts`;
 * - `/docs/reference/<package>/llms.txt`: the same index with only one
 *   package's pages.
 *
 * Planned pages are not listed: they are not written yet. A page that is
 * in no area is listed once at the end, under "More".
 */

/** The page that says what these files are and how to give them to an
 *  assistant, which the index names first. */
export const ASSISTANT_GUIDE = '/docs/learn/docs-for-assistants';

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

/** The first sentence of a page's description, for its line of an
 *  index: the text up to the first full stop, question or exclamation
 *  mark that ends a sentence. */
export function firstSentence(text: string): string {
  return /^.*?[.!?](?=\s|$)/s.exec(text.trim())?.[0] ?? text.trim();
}

/** A page as one line of an index: its title, its Markdown's address and
 *  the first sentence of its description. */
function line(page: DocsPage): string {
  const about = page.data.description
    ? `: ${firstSentence(page.data.description)}`
    : '';
  return `- [${page.data.title}](${SITE.url}${markdownUrl(page.url)})${about}`;
}

/** A package's group of the reference. */
type NavPackage = ReturnType<typeof navPackages>[number];

/** The address of a package's own index, in its reference folder. */
export function packageIndexUrl(pkg: NavPackage): string {
  return `${pkg.url}/llms.txt`;
}

export { navPackages };

/** The index's list of the files of whole pages: a line for each, with
 *  the pages it holds. */
function partLines(files: LlmsPartFile[]): string {
  return files
    .map(f => {
      const of = f.count > 1 ? ` (${f.index} of ${f.count})` : '';
      const kb = Math.ceil(Buffer.byteLength(f.text) / 1000);
      return `- [${f.title}${of}](${SITE.url}${f.url}): ${kb} KB, ${f.pages.length} ${f.pages.length === 1 ? 'page' : 'pages'}: ${f.pages.join(', ')}.`;
    })
    .join('\n');
}

/** The site's index of every page. */
export async function llmsIndex(): Promise<string> {
  const files = await llmsParts();
  const full = await llmsFull();
  const areas = docsNav();
  const packages = navPackages();
  const ai = markdownPages().find(p => p.url === '/docs/learn/ai');
  const guide = markdownPages().find(p => p.url === ASSISTANT_GUIDE);
  const examples = areas.find(a => a.id === 'examples');
  return `${[
    `# ${SITE.name}`,
    `> ${SITE.description}`,
    [
      'Every docs page has a Markdown version at its own address with `.md` added, and every link below to a docs page goes to one.',
      'Examples there are whole files, each under the name it has in an app, so they can be copied as they are.',
      'A page whose first line says which app its code is for keeps the files for Next.js under a heading In Next.js, and the rest are a React app made with Vite.',
      'Every page is also in one file, and every part of the docs in a file of its own, listed below, each small enough to hand an assistant whole.',
      ...(guide
        ? [
            `How to give these files to an assistant: [${guide.data.title}](${SITE.url}${markdownUrl(guide.url)}).`,
          ]
        : []),
      ...(ai
        ? [
            `Rules for a coding assistant that prevent the usual mistakes, and prompts to paste: [${ai.data.title}](${SITE.url}${markdownUrl(ai.url)}).`,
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
    `## Every page in one file\n\n- [${SITE.name} docs: every page](${SITE.url}${FULL_URL}): ${sizeWords(Buffer.byteLength(full.text))}, ${full.pages.length} pages, every page whole in the sidebar's order. For an assistant that reads files from your project.`,
    `## Whole pages in files\n\nEach file holds every page of one part of the docs in the sidebar's order, as one text to attach to a chat or keep beside a project.\n\n${partLines(files)}`,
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

/** One package's index: only its pages, and the files that hold them
 *  whole. */
export async function packageIndex(pkg: NavPackage): Promise<string> {
  const pages = sectionPages(pkg, pageMap());
  const overview = pages[0];
  const files = (await llmsParts()).filter(
    f => f.title === `Reference: ${pkg.title}`
  );
  return `${[
    `# ${pkg.title}`,
    ...(overview?.data.description ? [`> ${overview.data.description}`] : []),
    `The ${pkg.title} pages of the ${SITE.name} reference, each a link to its Markdown. Every page of the docs: ${SITE.url}/llms.txt.`,
    ...(files.length
      ? [`## These pages in one text\n\n${partLines(files)}`]
      : []),
    `## Pages\n\n${pages.map(line).join('\n')}`,
  ].join('\n\n')}\n`;
}

/** A file of whole pages with its address. */
export interface LlmsPartFile extends PartFile {
  /** `/llms/guides-layout.txt`. */
  url: string;
}

/** The address of a file of whole pages by its name. */
export function partUrl(name: string): string {
  return `/llms/${name}.txt`;
}

/** The address of the one file of every page. */
export const FULL_URL = '/llms-full.txt';

let full: Promise<WholeFile> | undefined;

/** Every page in one file, in the sidebar's order, made once. */
export function llmsFull(): Promise<WholeFile> {
  full ??= partGroups().then(groups =>
    wholeFile(groups, {
      name: `${SITE.name} docs`,
      index: `${SITE.url}/llms.txt`,
    })
  );
  return full;
}

/** The groups the files of whole pages are made from: Learn whole, each
 *  group of Guides and of the reference (a package each), and what no
 *  area holds. */
async function partGroups(): Promise<PartGroup[]> {
  const out: PartGroup[] = [];
  const asPart = async (page: DocsPage, area?: string): Promise<PartPage> => ({
    title: page.data.title,
    address: `${SITE.url}${page.url}`,
    markdown: `${SITE.url}${markdownUrl(page.url)}`,
    text: await markdownBody(page),
    ...(area === 'reference' ? { tablesApart: true } : {}),
  });
  for (const group of pageGroups()) {
    const whole = !group.area || group.area === 'learn';
    const sections = whole
      ? [{ title: undefined, pages: pagesOf(group) }]
      : group.sections;
    for (const section of sections) {
      const title = section.title
        ? `${group.title}: ${section.title}`
        : group.title;
      const pages: PartPage[] = [];
      for (const page of section.pages)
        pages.push(await asPart(page, group.area));
      out.push({
        slug: section.title
          ? `${slugOf(group.title)}-${slugOf(section.title)}`
          : slugOf(group.title),
        title,
        pages,
      });
    }
  }
  return out;
}

let parts: Promise<LlmsPartFile[]> | undefined;

/** Every file of whole pages, in the sidebar's order, made once. */
export function llmsParts(): Promise<LlmsPartFile[]> {
  parts ??= partGroups().then(groups =>
    groups.flatMap(group =>
      partFiles(group, {
        name: `${SITE.name} docs`,
        index: `${SITE.url}/llms.txt`,
      }).map(file => ({ ...file, url: partUrl(file.name) }))
    )
  );
  return parts;
}
