/* COMPATIBILITY.md against the code. The page names every closed list a
   published entry reaches, and every attribute and class the engine writes
   into a page; this fails when the code has one the page does not name, or
   the page names a list the code no longer has. It cannot judge what the
   page says about each one. */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { findClosedLists } from './lib/closed-lists';

const ROOT = join(import.meta.dirname, '..');
const PAGE = readFileSync(join(ROOT, 'COMPATIBILITY.md'), 'utf8');

/** The text of one `## ` section of the page, by its heading. */
function section(heading: string): string {
  const start = PAGE.indexOf(`\n## ${heading}\n`);
  if (start < 0) throw new Error(`COMPATIBILITY.md has no "## ${heading}"`);
  const end = PAGE.indexOf('\n## ', start + 1);
  return PAGE.slice(start, end < 0 ? undefined : end);
}

/** The names in the first cell of every table row of a section. */
function listedNames(text: string): Set<string> {
  const names = new Set<string>();
  for (const line of text.split('\n')) {
    if (!line.startsWith('| `')) continue;
    const cell = line.split(' | ')[0] ?? '';
    for (const name of cell.matchAll(/`([^`]+)`/g)) names.add(name[1] ?? '');
  }
  return names;
}

/** The packages' own source, tests and scripts aside. */
function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const path = join(dir, entry.name);
    if (entry.isDirectory())
      return entry.name === 'node_modules' || entry.name.startsWith('__')
        ? []
        : sources(path);
    return /\.tsx?$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name)
      ? [path]
      : [];
  });
}

const PACKAGES = join(ROOT, 'packages');
const SOURCE = readdirSync(PACKAGES).flatMap(dir =>
  sources(join(PACKAGES, dir, 'src')).map(path => readFileSync(path, 'utf8'))
);

describe('COMPATIBILITY.md', () => {
  const lists = findClosedLists();
  const listed = listedNames(section('Closed lists that may grow'));

  it('names every closed list the published entries reach', () => {
    const missing = lists
      .filter(list => !listed.has(list.name))
      .map(list => `${list.name} (${list.file}): ${list.values.join(', ')}`);
    expect(missing).toEqual([]);
  });

  it('names no closed list the code no longer has', () => {
    const found = new Set(lists.map(list => list.name));
    expect([...listed].filter(name => !found.has(name))).toEqual([]);
  });

  it('names the fields added since the first release that draw', () => {
    const format = section('The document format');
    for (const field of ['`dash`', '`padding`', '`font`'])
      expect(format, field).toContain(field);
    expect(format).toContain("**Dashed outlines and a frame's padding.**");
    expect(format).toContain("**A theme's own font.**");
  });

  it('names every attribute the engine writes', () => {
    const written = new Set(
      SOURCE.flatMap(text =>
        [...text.matchAll(/data-drawsmith-[a-z-]*[a-z]/g)].map(m => m[0])
      )
    );
    expect([...written].filter(name => !PAGE.includes(`\`${name}\``))).toEqual(
      []
    );
  });

  it('names every class the engine writes', () => {
    const written = new Set(
      SOURCE.flatMap(text =>
        [
          ...text.matchAll(
            /(?:className[:=]\s*|class=\\?")['"`]?(drawsmith-[a-z-]*[a-z])['"` ]/g
          ),
        ].map(m => m[1] ?? '')
      )
    );
    expect(written.size).toBeGreaterThan(10);
    expect([...written].filter(name => !PAGE.includes(`\`${name}\``))).toEqual(
      []
    );
  });
});
