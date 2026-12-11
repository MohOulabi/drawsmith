import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Metadata } from 'next';
import { EXAMPLES } from '~/examples';
import { diskPath, filesOfEntry } from '~/lib/example-files';
import { SITE } from '~/lib/site';
import { source } from '~/lib/source';
import type { GalleryApp, GalleryEntry } from './entries';

/** The ready-made editor's block, which the registry's `Editor` is. */
const EDITOR_BLOCKS = '@lineweight/lineweight @lineweight/whole-editor';

/** What an example needs, read from the imports of the files it shows:
 *  the published packages, and whether it copies the ready-made editor
 *  from the registry. */
export function needsOf(example: string): {
  packages: string[];
  registry: boolean;
} {
  const entry = EXAMPLES[example];
  if (!entry) throw new Error(`no example is named ${example}`);
  const found = new Set<string>();
  let registry = false;
  for (const { path } of filesOfEntry(entry)) {
    const text = readFileSync(
      join(process.cwd(), 'examples', diskPath(example, entry, path)),
      'utf8'
    );
    for (const [, name] of text.matchAll(/from '(@drawsmith\/[a-z-]+)/g))
      if (name) found.add(name);
    if (text.includes("from '@/components/lineweight/")) registry = true;
  }
  // The ready-made editor is built on the editing entry and draws with
  // the built-in icons, and the viewer and the editor draw through the
  // engine, so all three are installed.
  if (registry) {
    found.add('@drawsmith/react');
    found.add('@drawsmith/icons');
  }
  if (found.size) found.add('@drawsmith/core');
  return { packages: [...found].sort(), registry };
}

/** What a whole app needs, read from the imports of the files it shows,
 *  as `needsOf` reads an example's. The ready-made editor is imported
 *  through the `@/` alias a host has after `shadcn add`. */
export function needsOfApp(app: GalleryApp): {
  packages: string[];
  registry: boolean;
} {
  const found = new Set<string>();
  let registry = false;
  for (const file of app.files) {
    const text = readFileSync(
      join(process.cwd(), '..', app.folder, file),
      'utf8'
    );
    for (const [, name] of text.matchAll(/from '(@drawsmith\/[a-z-]+)/g))
      if (name) found.add(name);
    if (text.includes("from '@/components/")) registry = true;
  }
  if (registry) {
    found.add('@drawsmith/react');
    found.add('@drawsmith/icons');
  }
  if (found.size) found.add('@drawsmith/core');
  return { packages: [...found].sort(), registry };
}

/** What a gallery entry needs, whether it runs a docs' example or is a
 *  whole app. */
export function needsOfEntry(entry: GalleryEntry): {
  packages: string[];
  registry: boolean;
} {
  if (entry.app) return needsOfApp(entry.app);
  if (!entry.example) throw new Error(`${entry.name} runs nothing`);
  return needsOf(entry.example);
}

/** The lines that install what a gallery entry needs. */
export function installLinesOf(entry: GalleryEntry): string {
  return linesFor(needsOfEntry(entry));
}

/** The lines that install what an example needs. */
export function installLines(example: string): string {
  return linesFor(needsOf(example));
}

function linesFor({
  packages,
  registry,
}: {
  packages: string[];
  registry: boolean;
}): string {
  const lines = [`npm install ${packages.join(' ')}`];
  if (registry) lines.push(`npx shadcn@latest add ${EDITOR_BLOCKS}`);
  return lines.join('\n');
}

/** A docs page's title by its address, so a link names the page as the
 *  page names itself. */
export function docsTitle(href: string): string {
  const slugs = href
    .replace(/^\/docs\/?/, '')
    .split('/')
    .filter(Boolean);
  const page = source.getPage(slugs);
  if (!page) throw new Error(`no docs page at ${href}`);
  return page.data.title;
}

/** Where an example's code is read on GitHub. */
export function githubUrl(entry: GalleryEntry): string {
  const kind = /\.[a-z]+$/.test(entry.github) ? 'blob' : 'tree';
  return `${SITE.repository}/${kind}/${SITE.branch}/${entry.github}`;
}

/** A page of the gallery for search engines and share cards. */
export function galleryMetadata(
  path: string,
  title: string,
  description: string,
  image: string
): Metadata {
  return {
    title,
    description,
    alternates: { canonical: path },
    openGraph: {
      type: 'website',
      siteName: SITE.name,
      title,
      description,
      url: path,
      locale: 'en',
      images: [{ url: image, width: 1200, height: 630 }],
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description,
      images: [image],
    },
  };
}
