// Moves the Markdown of each docs page and each package's llms.txt from
// where Next writes them (`out/markdown/...`) to the addresses they are
// served at, beside the pages: `out/docs/learn/install.md`,
// `out/docs/reference/core/llms.txt`. A docs page's route takes every
// address under /docs, so the files are made under /markdown and moved
// here, after `next build`.
//
//   bun scripts/place-markdown.ts      (from site/, after next build)

import {
  existsSync,
  mkdirSync,
  readdirSync,
  renameSync,
  rmSync,
} from 'node:fs';
import { dirname, join, relative } from 'node:path';

/** Every file under a folder. */
function filesUnder(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const path = join(dir, entry.name);
    return entry.isDirectory() ? filesUnder(path) : [path];
  });
}

/** Moves the made files into place and gives how many it moved. A file
 *  that would replace one already there stops it. */
export function placeMarkdown(out: string): number {
  const made = join(out, 'markdown');
  if (!existsSync(made))
    throw new Error(`no Markdown was made: ${relative(out, made)} is missing`);
  const files = filesUnder(made);
  for (const file of files) {
    const to = join(out, relative(made, file));
    if (existsSync(to))
      throw new Error(`${relative(out, to)} is already there`);
    mkdirSync(dirname(to), { recursive: true });
    renameSync(file, to);
  }
  rmSync(made, { recursive: true });
  return files.length;
}

if (import.meta.main) {
  const count = placeMarkdown(join(import.meta.dir, '../out'));
  console.log(`Placed ${count} Markdown files beside their pages`);
}
