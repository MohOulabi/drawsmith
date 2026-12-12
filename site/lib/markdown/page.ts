import { hostLine } from '../hosts';
import { SITE_URL_TOKEN } from '../remark-site-url';
import { SITE } from '../site';
import { type DocsPage, source } from '../source';
import { markdownUrl } from './address';
import { markdownComponents } from './components';
import { leftOver } from './left-over';

/*
 * A docs page as one Markdown file: front matter with what the page says
 * about itself, its title and lead, then its body as the framework wrote
 * it from the page's source with the site's components printed in
 * Markdown (`components.tsx`). Nothing in it is made up: `updated` is the
 * date of the page's last commit, and there is no version, since the
 * packages carry none yet.
 */

/** Every page that has a Markdown version: every docs page. An old
 *  address (`lib/moved.ts`) is no page and has none. */
export function markdownPages(): DocsPage[] {
  return source.getPages();
}

/** A value of front matter, as YAML reads it. */
function yaml(value: string): string {
  return JSON.stringify(value);
}

/** The day a date falls on, `2026-11-30`. */
function day(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/** The front matter of a page's Markdown. */
function frontMatter(page: DocsPage): string {
  const lines = [
    `title: ${yaml(page.data.title)}`,
    ...(page.data.description
      ? [`description: ${yaml(page.data.description)}`]
      : []),
    `url: ${yaml(`${SITE.url}${page.url}`)}`,
    ...(page.data.packages?.length
      ? [`packages: [${page.data.packages.map(yaml).join(', ')}]`]
      : []),
    ...(page.data.runs ? [`runs: ${yaml(page.data.runs)}`] : []),
    ...(page.data.layer ? [`layer: ${page.data.layer}`] : []),
    ...(page.data.hosts?.length
      ? [`hosts: [${page.data.hosts.join(', ')}]`]
      : []),
    ...(page.data.lastModified
      ? [`updated: ${day(new Date(page.data.lastModified))}`]
      : []),
  ];
  return `---\n${lines.join('\n')}\n---`;
}

const bodies = new Map<string, Promise<string>>();

/** A page's Markdown body: its title, lead and content, no front matter.
 *  Made once per page and kept: the page's own Markdown file, the file of
 *  every page and the files of each part all ask for it. */
export function markdownBody(page: DocsPage): Promise<string> {
  let body = bodies.get(page.url);
  if (!body) {
    body = makeBody(page);
    bodies.set(page.url, body);
  }
  return body;
}

async function makeBody(page: DocsPage): Promise<string> {
  const text = await page.data.getText('processed', {
    components: markdownComponents(page.url),
  });
  const content = text.replaceAll(SITE_URL_TOKEN, SITE.url).trim();
  const out = [
    `# ${page.data.title}`,
    page.data.hosts ? hostLine(page.data.hosts) : '',
    page.data.description ?? '',
    content,
  ]
    .filter(Boolean)
    .join('\n\n');
  const problems = leftOver(out);
  if (problems.length)
    throw new Error(
      `the Markdown of ${page.url} still holds ${problems.join(' and ')}`
    );
  return `${out}\n`;
}

/** A page's whole Markdown file. */
export async function pageMarkdown(page: DocsPage): Promise<string> {
  return `${frontMatter(page)}\n\n${await markdownBody(page)}`;
}

/** The page whose Markdown is at an address, if any. */
export function pageAtMarkdown(address: string): DocsPage | undefined {
  return markdownPages().find(p => markdownUrl(p.url) === address);
}
