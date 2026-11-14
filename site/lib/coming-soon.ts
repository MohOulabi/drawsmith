/*
 * The pages that are planned and not yet written, which the sidebar shows
 * where they will go, and what is planned, read from the roadmap
 * (`roadmap.ts`), which holds every plan and limit as one list. When a
 * planned page is written, take its line out here.
 */

import { AREA_NAMES, ROADMAP, type RoadmapArea } from './roadmap';

/** One group of plans. */
export interface PlanGroup {
  title: string;
  /** Where things stand today, in a sentence. */
  today?: string;
  plans: string[];
}

/** A page that is planned, shown in the sidebar where it will go and
 *  marked as coming soon. `group` is the id of the roadmap item it belongs
 *  to: the old Coming soon page holds an anchor of that id which leads to
 *  the item on the board. */
export interface PlannedPage {
  /** Where it will join the sidebar: an area's title (`Use cases`,
   *  `Packages`) or a package's (`@drawsmith/export`). */
  section: string;
  name: string;
  group: string;
}

/** The planned pages, in the order the sidebar shows them. When one is
 *  written, take its line out. */
export const PLANNED_PAGES: PlannedPage[] = [
  { section: 'Packages', name: 'Use it in Vue', group: 'vue' },
  { section: 'Packages', name: 'Use it in Svelte', group: 'svelte' },
  { section: 'Packages', name: 'A web component', group: 'web-component' },
  { section: '@drawsmith/core', name: 'Read PlantUML', group: 'plantuml' },
  { section: '@drawsmith/export', name: 'Export to PDF', group: 'pdf' },
  {
    section: '@drawsmith/core',
    name: 'Rich text, layers and pages',
    group: 'rich-text',
  },
  {
    section: 'Use cases',
    name: 'Skills for coding assistants',
    group: 'assistant-skills',
  },
];

/** Everything planned or being built, grouped by the part of Drawsmith it
 *  is about, as the roadmap holds it. */
export const COMING_SOON: PlanGroup[] = (() => {
  const groups = new Map<RoadmapArea, PlanGroup>();
  for (const item of ROADMAP) {
    if (item.status === 'limit' || item.status === 'considered') continue;
    let group = groups.get(item.area);
    if (!group) {
      group = { title: AREA_NAMES[item.area], plans: [] };
      groups.set(item.area, group);
    }
    group.plans.push(item.description);
  }
  return [...groups.values()];
})();
