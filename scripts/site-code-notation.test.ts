/* The notation the site's examples carry in comments: read out of the
   file, it leaves exactly the file a reader writes, which is what a code
   block shows and what its Copy button copies. Every file of the site's
   examples is held to that, and to notation the site can read. */

import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';
import { linkSpots, namesOf } from '../site/lib/code-links';
import {
  excerptOf,
  importFold,
  importRun,
  readNotation,
  sayLines,
} from '../site/lib/code-notation';

const EXAMPLES = join(import.meta.dirname, '../site/examples');

function filesUnder(dir: string): string[] {
  return readdirSync(dir).flatMap(name => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? filesUnder(path) : [path];
  });
}

describe('reading the notation out of a file', () => {
  it('leaves the file as the reader writes it, in every comment form', () => {
    const read = readNotation(
      [
        "'use client';",
        "import { a } from 'a'; // [!code highlight]",
        '/* [!mark save:2] */',
        'const b = 1;',
        'const c = 2; // keep these words [!note A note.]',
        '<div>',
        '  {/* [!note On the span.] */}',
        '  <span />',
        '  <b /> {/* [!code ++] */}',
        '</div>',
        'old(); // [!code --]',
        "const url = 'https://example.com'; // [!code hl]",
      ].join('\n'),
      'sample.tsx'
    );
    expect(read.code).toBe(
      [
        "'use client';",
        "import { a } from 'a';",
        'const b = 1;',
        'const c = 2; // keep these words',
        '<div>',
        '  <span />',
        '  <b />',
        '</div>',
        'old();',
        "const url = 'https://example.com';",
      ].join('\n')
    );
    expect([...read.highlighted].sort((x, y) => x - y)).toEqual([2, 3, 4, 10]);
    expect(read.marks.get('save')).toEqual([3, 4]);
    expect([...read.added]).toEqual([7]);
    expect([...read.removed]).toEqual([9]);
    expect(read.notes).toEqual([
      { n: 1, line: 4, text: 'A note.' },
      { n: 2, line: 6, text: 'On the span.' },
    ]);
  });

  it('refuses notation it cannot place', () => {
    expect(() => readNotation("const s = '[!note x]';")).toThrow(/comment/);
    expect(() => readNotation('a(); // [!mark m:3]\nb();')).toThrow(
      /past the end/
    );
    expect(() => readNotation('a();\n// [!note last]')).toThrow(/no line/);
    expect(() => readNotation('a(); // [!code focus]')).toThrow(
      /does not read/
    );
    expect(() => readNotation('a(); // [!note ]')).toThrow(/no words/);
  });

  it('gives every file of the examples back whole, minus its notation', () => {
    const files = filesUnder(EXAMPLES).filter(f =>
      /\.(tsx?|jsx?|css)$/.test(f)
    );
    expect(files.length).toBeGreaterThan(100);
    let noted = 0;
    for (const file of files) {
      const text = readFileSync(file, 'utf8').replace(/\n$/, '');
      const read = readNotation(text, relative(EXAMPLES, file));
      expect(read.code, file).not.toMatch(/\[!(?:code|mark|note)\b/);
      if (!/\[!(?:code|mark|note)\b/.test(text)) {
        expect(read.code, file).toBe(text);
        continue;
      }
      noted++;
      // Only notation goes: what is left of each line is the line with
      // its notation and the comment that held only that taken out.
      const kept = text
        .split('\n')
        .filter(
          l =>
            !/^\s*(?:\/\/|\{?\/\*)\s*(?:\[![^\]]*\]\s*)+(?:\*\/\}?)?$/.test(l)
        )
        .map(l =>
          l
            .replace(
              /\s*(?:\{\/\*|\/\*|\/\/)\s*(?:\[![^\]]*\]\s*)+(?:\*\/\}?)?$/,
              ''
            )
            .replace(/\s*\[![^\]]*\]/g, '')
        );
      expect(read.code, file).toBe(kept.join('\n'));
    }
    expect(noted).toBeGreaterThanOrEqual(4);
  });

  it('strips the converted single-file example exactly', () => {
    const text = readFileSync(join(EXAMPLES, 'diagram-clicks.tsx'), 'utf8');
    const read = readNotation(text.replace(/\n$/, ''));
    expect(read.notes.map(n => n.n)).toEqual([1, 2]);
    expect(read.code).not.toContain('[!');
    expect(read.code).toContain(
      "        title='Checkout'\n        style={{ height: 200 }}\n        onNodeClick="
    );
    const at = read.code.split('\n').findIndex(l => l.includes('onNodeClick'));
    expect(read.notes[0]?.line).toBe(at + 1);
    expect([...read.highlighted].sort((a, b) => a - b)).toEqual([
      at + 1,
      at + 2,
      at + 3,
      at + 4,
    ]);
  });
});

describe('folding', () => {
  const code = [
    "'use client';",
    '',
    "import { a } from 'a';",
    'import {',
    '  b,',
    '  c,',
    "} from 'b';",
    "import 'c.css';",
    '',
    'export function X() {}',
  ].join('\n');

  it('finds the run of imports at the top', () => {
    expect(importRun(code)).toEqual({ first: 3, last: 8, count: 3 });
  });

  it('folds the imports only when the file marks lines outside them', () => {
    expect(importFold(readNotation(code))).toBeUndefined();
    const marked = readNotation(code.replace('X() {}', 'X() {} // [!code hl]'));
    expect(importFold(marked)).toEqual({ first: 3, last: 8, count: 3 });
    const inside = readNotation(
      `${code.replace("from 'a';", "from 'a'; // [!code hl]")} // [!code hl]`
    );
    expect(importFold(inside)).toBeUndefined();
  });
});

describe('excerpts and words', () => {
  it('keeps what an excerpt carries, numbered from its first line', () => {
    const read = readNotation(
      'a();\n  b(); // [!note B.]\n  c(); // [!mark m]\nd();'
    );
    const part = excerptOf(read, 2, 3);
    expect(part.code).toBe('b();\nc();');
    expect(part.notes).toEqual([{ n: 1, line: 1, text: 'B.' }]);
    expect(part.marks.get('m')).toEqual([2]);
  });

  it('says lines as a reader would', () => {
    expect(sayLines([4])).toBe('line 4');
    expect(sayLines([12, 13, 14])).toBe('lines 12 to 14');
    expect(sayLines([3, 7, 8, 9, 12])).toBe('lines 3, 7 to 9 and 12');
  });
});

describe('names linked in code', () => {
  const linkFor = (name: string) =>
    ['Diagram', 'DiagramProps.onNodeClick', 'coerceDoc'].includes(name)
      ? `/docs/${name}`
      : undefined;

  it('links what is imported from the library, and its props', () => {
    const code = [
      "import { Diagram } from '@drawsmith/react';",
      "import { useState } from 'react';",
      "import { coerceDoc as repair } from '@drawsmith/core';",
      'const Diagramx = 1; // Diagram',
      '<Diagram',
      "  title='Diagram'",
      '  onNodeClick={id => repair(id)}',
      '/>',
    ].join('\n');
    const spots = linkSpots(code, linkFor);
    expect(spots.map(s => `${s.line}:${s.col} ${s.name}`)).toEqual([
      '1:9 Diagram',
      '3:22 repair',
      '4:23 Diagram',
      '5:1 Diagram',
      '6:9 Diagram',
      '7:2 onNodeClick',
      '7:21 repair',
    ]);
    // Only a whole token is linked when the code is coloured, so the word
    // in the comment and the string stay plain; the list names each once.
    expect(namesOf(spots).map(n => n.name)).toEqual([
      'Diagram',
      'repair',
      'onNodeClick',
    ]);
  });
});
