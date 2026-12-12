/* How `site/scripts/move-to-src.ts` writes an example's entry when the
   example moves to the shape of a Vite app: the page becomes
   `src/App.tsx`, listed once and first, whether the entry lists its files
   one to a line or all on one line. */

import { describe, expect, it } from 'vitest';
import { movedEntry } from '../site/scripts/move-to-src';

const TO = new Map([
  ['app/page.tsx', 'src/App.tsx'],
  ['app/diagram.tsx', 'src/diagram.tsx'],
]);

/** How many times the entry names `src/App.tsx`. */
function apps(entry: string): number {
  return entry.split("'src/App.tsx'").length - 1;
}

describe('movedEntry', () => {
  it('lists src/App.tsx once and first when the files are one to a line', () => {
    const entry = [
      "    title: 'A diagram',",
      '    folder: true,',
      '    files: [',
      "      'app/page.tsx',",
      "      { path: 'app/diagram.tsx', tag: 'new' },",
      '    ],',
      "    runs: 'on the server',",
      '',
    ].join('\n');
    const moved = movedEntry(entry, TO);
    expect(apps(moved)).toBe(1);
    expect(moved).toBe(
      [
        "    title: 'A diagram',",
        "    host: 'vite',",
        '    folder: true,',
        '    files: [',
        "      { path: 'src/App.tsx', tag: 'changed' },",
        "      { path: 'src/diagram.tsx', tag: 'new' },",
        '    ],',
        "    runs: 'in the browser',",
        '',
      ].join('\n')
    );
  });

  it('lists src/App.tsx once and first when the files are on one line', () => {
    const entry = [
      "    title: 'A diagram',",
      '    folder: true,',
      "    files: ['app/page.tsx', { path: 'app/diagram.tsx', tag: 'new' }],",
      '',
    ].join('\n');
    const moved = movedEntry(entry, TO);
    expect(apps(moved)).toBe(1);
    expect(moved).toBe(
      [
        "    title: 'A diagram',",
        "    host: 'vite',",
        '    folder: true,',
        '    files: [',
        "      { path: 'src/App.tsx', tag: 'changed' },",
        "      { path: 'src/diagram.tsx', tag: 'new' },",
        '    ],',
        '',
      ].join('\n')
    );
  });

  it('keeps a page tagged on one line out of the list it adds to', () => {
    const entry = [
      "    title: 'A diagram',",
      "    host: 'vite',",
      "    files: [{ path: 'app/page.tsx', tag: 'changed' }, 'app/diagram.tsx'],",
      '',
    ].join('\n');
    const moved = movedEntry(entry, TO);
    expect(apps(moved)).toBe(1);
    expect(moved).toContain(
      "    files: [\n      { path: 'src/App.tsx', tag: 'changed' },\n      'src/diagram.tsx',\n    ],"
    );
  });
});
