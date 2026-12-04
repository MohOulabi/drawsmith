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
 *  marked as coming soon. `roadmap` is the id of the roadmap item it
 *  belongs to, which the board holds as an anchor. */
export interface PlannedPage {
  /** The area of the sidebar it will join. */
  area: 'learn' | 'guides' | 'reference';
  /** The title of the group it will join there. */
  group: string;
  name: string;
  roadmap: string;
}

/** The planned pages, in the order the sidebar shows them. When one is
 *  written, take its line out. */
export const PLANNED_PAGES: PlannedPage[] = [
  {
    area: 'learn',
    group: 'Concepts',
    name: 'Skills for coding assistants',
    roadmap: 'assistant-skills',
  },
  {
    area: 'guides',
    group: 'Show diagrams',
    name: 'Use it in Vue',
    roadmap: 'vue',
  },
  {
    area: 'guides',
    group: 'Show diagrams',
    name: 'Use it in Svelte',
    roadmap: 'svelte',
  },
  {
    area: 'guides',
    group: 'Show diagrams',
    name: 'A web component',
    roadmap: 'web-component',
  },
  {
    area: 'guides',
    group: 'Build an editor',
    name: 'Rich text, layers and pages',
    roadmap: 'rich-text',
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
