import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { excerptOf } from '~/lib/code-notation';
import { highlightCode, readFile } from '~/lib/highlight';
import { SITE_URL_TOKEN } from '~/lib/remark-site-url';
import { SITE } from '~/lib/site';

/** The repository's root, from the site's folder. */
const ROOT = join(process.cwd(), '..');

/** Whether a line is the one `marker` names: one holding it, or, for a
 *  marker starting with `^`, one starting with the rest. */
function marks(line: string, marker: string): boolean {
  return marker.startsWith('^')
    ? line.startsWith(marker.slice(1))
    : line.includes(marker);
}

/** The first and last line (from 1) of the lines of `text` from the first
 *  holding `from` to the first after it holding `to` (a marker starting
 *  with `^` names a line that starts with the rest, such as `^}` for the
 *  end of a function). */
export function excerptLines(
  text: string,
  from: string,
  to: string
): { first: number; last: number } {
  const lines = text.split('\n');
  const start = lines.findIndex(l => marks(l, from));
  if (start < 0) throw new Error(`no line holds ${JSON.stringify(from)}`);
  const end = lines.findIndex((l, i) => i >= start && marks(l, to));
  if (end < 0) throw new Error(`no line after it holds ${JSON.stringify(to)}`);
  return { first: start + 1, last: end + 1 };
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
  const language = lang ?? file.slice(file.lastIndexOf('.') + 1);
  const text = readFileSync(join(ROOT, file), 'utf8')
    .replace(/\n$/, '')
    .replaceAll(SITE_URL_TOKEN, SITE.url);
  // A file of the site's own examples is named as the reader would have
  // it in their app, by its name alone; it is linked on GitHub beside the
  // example that runs it.
  const title = file.startsWith('site/examples/')
    ? file.slice('site/examples/'.length)
    : file;
  // The notation is read from the whole file, so an excerpt shows what
  // its lines carry and none of the comments that say it.
  const whole = readFile(text, language, file);
  if (!(from && to)) return highlightCode(text, language, title);
  const { first, last } = excerptLines(whole.code, from, to);
  return highlightCode(whole.code, language, title, {
    read: excerptOf(whole, first, last),
    noFold: true,
  });
}
