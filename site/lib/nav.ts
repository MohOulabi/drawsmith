import type * as PageTree from 'fumadocs-core/page-tree';
import { PLANNED_PAGES } from './coming-soon';
import { source } from './source';

/*
 * The docs' navigation, made from the pages' meta.json files. The docs
 * have three areas, Start, Use cases and Packages, and the sidebar shows
 * only the one the reader is in. In Packages it lists the packages, and
 * inside one it shows that package's own Overview, Guides, Reference and
 * Examples. Previous and next stay inside one area, and inside one
 * package.
 */

/** One link of the sidebar. `soon` marks a page that is planned and not
 *  written, `depth` a page inside a folder of its list. */
export interface NavLink {
  name: string;
  url: string;
  soon?: boolean;
  depth?: number;
}

/** A run of links under an optional plain head. */
export interface NavSection {
  title?: string;
  items: NavLink[];
}

/** A package's own pages: its overview, then its guides, its reference
 *  and its examples. */
export interface NavPackage {
  title: string;
  url: string;
  sections: NavSection[];
}

/** One of the three areas. */
export interface NavArea {
  id: 'start' | 'use-cases' | 'packages';
  title: string;
  url: string;
  sections: NavSection[];
  /** In Packages, each package's own pages. */
  packages: NavPackage[];
}

/** Where a page sits, for its breadcrumbs and its neighbours. */
export interface NavPlace {
  area: NavArea;
  package?: NavPackage;
  section?: string;
  /** The pages it is read among, in order, for previous and next. */
  run: NavLink[];
}

const AREA_IDS: Record<string, NavArea['id']> = {
  Start: 'start',
  'Use cases': 'use-cases',
  Packages: 'packages',
};

function nameOf(node: { name?: unknown }): string {
  return String(node.name ?? '');
}

/** A folder's pages as links, its own index first, an inner folder's
 *  pages one step in under its first. */
function linksOf(folder: PageTree.Folder, depth = 0): NavLink[] {
  const out: NavLink[] = [];
  if (folder.index)
    out.push({ name: nameOf(folder.index), url: folder.index.url, depth });
  for (const child of folder.children) {
    if (child.type === 'page')
      out.push({ name: nameOf(child), url: child.url, depth });
    else if (child.type === 'folder')
      // An inner folder's first page heads it, and the rest sit under it.
      out.push(
        ...linksOf(child, depth).map((link, i) =>
          i === 0 ? link : { ...link, depth: (link.depth ?? 0) + 1 }
        )
      );
  }
  return out;
}

/** A package folder's pages, divided by its separators: the overview
 *  first, then a section for each separator. */
function packageOf(folder: PageTree.Folder): NavPackage {
  const sections: NavSection[] = [{ items: [] }];
  if (folder.index)
    sections[0]?.items.push({ name: 'Overview', url: folder.index.url });
  for (const child of folder.children) {
    if (child.type === 'separator')
      sections.push({ title: nameOf(child), items: [] });
    else if (child.type === 'page')
      sections[sections.length - 1]?.items.push({
        // The page before the first separator is the package's overview.
        name: sections.length === 1 ? 'Overview' : nameOf(child),
        url: child.url,
      });
    else sections[sections.length - 1]?.items.push(...linksOf(child));
  }
  return {
    title: nameOf(folder),
    url: folder.index?.url ?? sections[0]?.items[0]?.url ?? '',
    sections: sections.filter(s => s.items.length),
  };
}

/** Every area, with its sections and, in Packages, each package. Planned
 *  pages join the list their `section` names, marked. */
export function docsNav(): NavArea[] {
  const areas: NavArea[] = [];
  for (const node of source.getPageTree().children) {
    if (node.type !== 'folder') continue;
    const id = AREA_IDS[nameOf(node)];
    if (!id) continue;
    if (id === 'packages') {
      const packages = node.children
        .filter((c): c is PageTree.Folder => c.type === 'folder')
        .map(packageOf);
      areas.push({
        id,
        title: nameOf(node),
        url: node.index?.url ?? packages[0]?.url ?? '',
        sections: [
          {
            items: [
              ...(node.index
                ? [{ name: nameOf(node.index), url: node.index.url }]
                : []),
              ...packages.map(p => ({ name: p.title, url: p.url })),
            ],
          },
        ],
        packages,
      });
    } else
      areas.push({
        id,
        title: nameOf(node),
        url: node.index?.url ?? linksOf(node)[0]?.url ?? '',
        sections: [{ items: linksOf(node) }],
        packages: [],
      });
  }
  for (const planned of PLANNED_PAGES) {
    const link = {
      name: planned.name,
      url: `/docs/roadmap#${slug(planned.group)}`,
      soon: true,
    };
    const area = areas.find(a => a.title === planned.section);
    if (area) {
      area.sections[area.sections.length - 1]?.items.push(link);
      continue;
    }
    const pkg = areas
      .flatMap(a => a.packages)
      .find(p => p.title === planned.section);
    const guides = pkg?.sections.find(s => s.title === 'Guides');
    (guides ?? pkg?.sections[0])?.items.push(link);
  }
  return areas;
}

function slug(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

/** Where the page at `url` sits, or undefined for a page outside the
 *  three areas. */
export function placeOf(url: string, areas = docsNav()): NavPlace | undefined {
  const written = (links: NavLink[]) => links.filter(l => !l.soon);
  for (const area of areas) {
    for (const pkg of area.packages)
      for (const section of pkg.sections)
        if (section.items.some(i => i.url === url))
          return {
            area,
            package: pkg,
            ...(section.title ? { section: section.title } : {}),
            run: written(pkg.sections.flatMap(s => s.items)),
          };
    const links = area.sections.flatMap(s => s.items);
    if (links.some(i => i.url === url)) return { area, run: written(links) };
  }
  return undefined;
}

/** The pages before and after one, inside its own area or package. */
export function neighboursOf(url: string): {
  previous?: NavLink;
  next?: NavLink;
} {
  const place = placeOf(url);
  if (!place) return {};
  const at = place.run.findIndex(l => l.url === url);
  return {
    ...(at > 0 ? { previous: place.run[at - 1] } : {}),
    ...(at >= 0 && at < place.run.length - 1
      ? { next: place.run[at + 1] }
      : {}),
  };
}
