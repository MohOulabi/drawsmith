import type { ReactNode } from 'react';
import { DocsFrame, type NavSection } from '~/components/docs-frame';
import { slugOf } from '~/components/mdx';
import { PLANNED_PAGES } from '~/lib/coming-soon';
import { source } from '~/lib/source';

/** The sidebar's sections, from the pages' meta.json files: each
 *  separator starts a section with a plain head. Pages that are planned
 *  and not yet written are listed after them, marked. */
function sections(): NavSection[] {
  const out: NavSection[] = [];
  for (const node of source.getPageTree().children) {
    if (node.type === 'separator') {
      out.push({ title: String(node.name ?? ''), items: [] });
      continue;
    }
    if (node.type !== 'page') continue;
    if (out.length === 0) out.push({ title: 'Docs', items: [] });
    out[out.length - 1]?.items.push({
      name: String(node.name),
      url: node.url,
    });
  }
  // Planned pages follow the written ones of their section, each linking
  // to its plans on the Coming soon page.
  for (const planned of PLANNED_PAGES) {
    const section = out.find(s => s.title === planned.section);
    section?.items.push({
      name: planned.name,
      url: `/docs/coming-soon#${slugOf(planned.group)}`,
      soon: true,
    });
  }
  return out;
}

export default function Layout({ children }: { children: ReactNode }) {
  return <DocsFrame sections={sections()}>{children}</DocsFrame>;
}
