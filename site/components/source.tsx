import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { highlightCode } from '~/lib/highlight';
import { SITE_URL_TOKEN } from '~/lib/remark-site-url';
import { SITE } from '~/lib/site';

/** The repository's root, from the site's folder. */
const ROOT = join(process.cwd(), '..');

/** The lines of `text` from the first holding `from` to the first after it
 *  holding `to`, with their common indent taken off. */
export function excerpt(text: string, from: string, to: string): string {
  const lines = text.split('\n');
  const start = lines.findIndex(l => l.includes(from));
  if (start < 0) throw new Error(`no line holds ${JSON.stringify(from)}`);
  const end = lines.findIndex((l, i) => i >= start && l.includes(to));
  if (end < 0) throw new Error(`no line after it holds ${JSON.stringify(to)}`);
  const part = lines.slice(start, end + 1);
  const indent = Math.min(
    ...part.filter(l => l.trim()).map(l => l.length - l.trimStart().length)
  );
  return part.map(l => l.slice(indent)).join('\n');
}

/**
 * Code read from a file of the repository when the site is built, whole or
 * from the line holding `from` to the line holding `to`, so the page shows
 * the code as it is and the build fails when it moves. The site's address,
 * written as its token, is filled in.
 */
export async function Source({
  file,
  from,
  to,
  lang,
}: {
  file: string;
  from?: string;
  to?: string;
  lang?: string;
}) {
  const text = readFileSync(join(ROOT, file), 'utf8');
  // A file may name the site's address by its token, as code on a page
  // does: it is filled here the same way.
  const code = (from && to ? excerpt(text, from, to) : text).replaceAll(
    SITE_URL_TOKEN,
    SITE.url
  );
  return highlightCode(
    code,
    lang ?? file.slice(file.lastIndexOf('.') + 1),
    file
  );
}
