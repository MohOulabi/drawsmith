import type * as PageTree from 'fumadocs-core/page-tree';
import { GALLERY, GROUPS } from '../gallery/entries';
import { PLANNED_PAGES } from './coming-soon';
import { isHidden } from './hidden';
import { source } from './source';

/*
 * The docs' navigation, made from the pages' meta.json files. The docs
 * have four areas, Learn, Guides, Reference and Examples, and the sidebar
 * shows the one the reader is in as one fixed list in groups: a separator
 * in an area's meta.json starts a group, and in the reference each
 * package's folder is a group, with the pages listed after it in the
 * area's own meta.json. Every page has one place in one list. Previous and
 * next run through a whole area, across its groups, and the last page of
 * an area leads to the next area.
 */

/** One link of the sidebar. `soon` marks a page that is planned and not
 *  written, whose address is empty while the roadmap is out of sight. */
export interface NavLink {
  name: string;
  url: string;
  soon?: boolean;
}

/** A group of links under an optional head. A package's group in the
 *  reference has its hub's address as `url`. */
export interface NavSection {
  title?: string;
  url?: string;
  items: NavLink[];
  /** A group that is planned and holds no page yet. */
  soon?: NavLink;
}

/** The four areas, in the order of the tabs. */
export const AREA_IDS = ['learn', 'guides', 'reference', 'examples'] as const;

/** One of the four areas. */
export interface NavArea {
  id: (typeof AREA_IDS)[number];
  title: string;
  /** The area's first page, where its tab leads. */
  url: string;
  sections: NavSection[];
}

/** Where a page sits, for its breadcrumbs and its neighbours. */
export interface NavPlace {
  area: NavArea;
  /** The title of its group, when the group has one. */
  section?: string;
  /** The pages of its area in order, for previous and next. */
  run: NavLink[];
}

function nameOf(node: { name?: unknown }): string {
  return String(node.name ?? '');
}

/** An area's folder as groups: a separator starts a group, a folder is a
 *  group of its own (its index first, as "Overview"), and a page after a
 *  folder joins the folder's group. */
function sectionsOf(folder: PageTree.Folder): NavSection[] {
  const sections: NavSection[] = [{ items: [] }];
  const last = () => sections[sections.length - 1] as NavSection;
  if (folder.index)
    last().items.push({ name: nameOf(folder.index), url: folder.index.url });
  for (const child of folder.children) {
    if (child.type === 'separator')
      sections.push({ title: nameOf(child), items: [] });
    else if (child.type === 'page')
      last().items.push({ name: nameOf(child), url: child.url });
    else {
      // The folder's own page heads its group: its index, which the tree
      // lists among the pages when meta.json names it.
      const pages = child.children.filter(
        (c): c is PageTree.Item => c.type === 'page'
      );
      const hub =
        child.index ??
        pages.find(p =>
          pages.every(o => o === p || o.url.startsWith(`${p.url}/`))
        );
      const items: NavLink[] = [];
      if (hub) items.push({ name: 'Overview', url: hub.url });
      for (const page of pages)
        if (page !== hub) items.push({ name: nameOf(page), url: page.url });
      sections.push({
        title: nameOf(child),
        ...(hub ? { url: hub.url } : {}),
        items,
      });
    }
  }
  return sections.filter(s => s.items.length);
}

/** The gallery as an area: one group for each of its groups. */
function examplesArea(): NavArea {
  return {
    id: 'examples',
    title: 'Examples',
    url: '/examples',
    sections: [
      { items: [{ name: 'Every example', url: '/examples' }] },
      ...GROUPS.map(group => ({
        title: group.title,
        items: GALLERY.filter(e => e.group === group.id).map(e => ({
          name: e.title,
          url: `/examples/${e.name}`,
        })),
      })),
    ],
  };
}

/** Every area, with its groups. Planned pages join the group their
 *  `group` names, marked. */
export function docsNav(): NavArea[] {
  const areas: NavArea[] = [];
  for (const node of source.getPageTree().children) {
    if (node.type !== 'folder') continue;
    const title = nameOf(node);
    const id = AREA_IDS.find(a => a === title.toLowerCase());
    if (!id) continue;
    const sections = sectionsOf(node);
    areas.push({
      id,
      title,
      url: sections[0]?.items[0]?.url ?? '',
      sections,
    });
  }
  areas.push(examplesArea());
  // A planned page leads to the roadmap, and nowhere while that is hidden.
  const shown = !isHidden('/docs/roadmap');
  for (const planned of PLANNED_PAGES) {
    const area = areas.find(a => a.id === planned.area);
    if (!area) continue;
    const link: NavLink = {
      name: planned.name,
      url: shown ? `/docs/roadmap#${planned.roadmap}` : '',
      soon: true,
    };
    const at = area.sections.findIndex(s => s.title === planned.group);
    if (planned.ownGroup)
      area.sections.splice(at < 0 ? area.sections.length : at + 1, 0, {
        title: planned.name,
        items: [],
        soon: link,
      });
    else (area.sections[at] ?? area.sections[0])?.items.push(link);
  }
  return areas.sort((a, b) => AREA_IDS.indexOf(a.id) - AREA_IDS.indexOf(b.id));
}

/** The pages of an area in order, the planned ones left out. */
export function runOf(area: NavArea): NavLink[] {
  return area.sections.flatMap(s => s.items).filter(l => !l.soon);
}

/** Where the page at `url` sits, or undefined for a page in no area. */
export function placeOf(url: string, areas = docsNav()): NavPlace | undefined {
  for (const area of areas)
    for (const section of area.sections)
      if (section.items.some(i => i.url === url && !i.soon))
        return {
          area,
          ...(section.title ? { section: section.title } : {}),
          run: runOf(area),
        };
  return undefined;
}

/** The pages before and after one in its area. The last page of an area
 *  leads to the next area, by that area's name. */
export function neighboursOf(url: string): {
  previous?: NavLink;
  next?: NavLink;
} {
  const areas = docsNav();
  const place = placeOf(url, areas);
  if (!place) return {};
  const at = place.run.findIndex(l => l.url === url);
  const following = areas[areas.indexOf(place.area) + 1];
  const next =
    at < place.run.length - 1
      ? place.run[at + 1]
      : following
        ? { name: following.title, url: following.url }
        : undefined;
  return {
    ...(at > 0 ? { previous: place.run[at - 1] } : {}),
    ...(next ? { next } : {}),
  };
}

/** The packages' groups of the reference, each with its hub. */
export function navPackages(): (NavSection & { title: string; url: string })[] {
  const reference = docsNav().find(a => a.id === 'reference');
  return (reference?.sections ?? []).filter(
    (s): s is NavSection & { title: string; url: string } =>
      Boolean(s.title && s.url)
  );
}
