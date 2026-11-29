import { describe, expect, it } from 'vitest';

import { meanings } from '../mermaid/test-helpers';
import type { FromPlantUMLResult } from './from-plantuml';
import { fromPlantUML } from './from-plantuml';
import { plantumlFiles } from './test-helpers';

/* A line that is not a statement of the diagram's type (prose from a chat
   reply, junk) must be reported and must change nothing: inserted after
   the @start line or before the @end line of a clean corpus file, the
   document keeps exactly the clean file's nodes, edges and groups. */

/** The folders read, and the files of each that are clean. */
const FOLDERS = [
  'sequence',
  'class',
  'activity',
  'state',
  'component',
  'deployment',
  'usecase',
];

/** [what it is, the line, the folders it is garbage for] */
const GARBAGE: [string, string, string[]][] = [
  ['prose', 'Here is the diagram you asked for', FOLDERS],
  ['prose', 'I hope this helps!', FOLDERS],
  // `Word: text` adds a member to a class named Word, so it is prose
  // only where no class can be named.
  [
    'prose with a colon',
    'Note: the arrows show the data flow',
    ['sequence', 'activity'],
  ],
  ['brackets', 'this is not plantuml ))) {{', FOLDERS],
  ['binary junk', '\u0000\u0001\u0002\u0003�\u0007', FOLDERS],
  ['long prose', 'lorem ipsum dolor sit amet '.repeat(4000), FOLDERS],
  ['long dashes', 'A -- '.repeat(20_000), FOLDERS],
  ['a Mermaid line', 'Alice->>+Bob: Hello', FOLDERS.slice(1)],
  ['a stray close', '}', FOLDERS.slice(1)],
];

function shape(r: FromPlantUMLResult): string {
  return r.status === 'ok' ? JSON.stringify([...meanings(r.doc)]) : r.status;
}

describe('a garbage line in a clean file', { timeout: 60_000 }, () => {
  const cases: [string, string, string, string][] = [];
  for (const folder of FOLDERS)
    for (const [path, text] of plantumlFiles(folder)) {
      if (/model-reply/.test(path)) continue;
      for (const [what, line, folders] of GARBAGE)
        if (folders.includes(folder)) cases.push([path, what, line, text]);
    }

  it('has cases', () => {
    expect(cases.length).toBeGreaterThan(10);
  });

  it.each(cases)('%s, with %s, changes nothing', (_, __, line, text) => {
    const clean = shape(fromPlantUML(text));
    const lines = text.replace(/\n$/, '').split('\n');
    const start = lines.findIndex(l => /^@start/.test(l)) + 1;
    const end = lines.findIndex(l => /^@end/.test(l));
    for (const at of [start, end]) {
      const dirty = [...lines.slice(0, at), line, ...lines.slice(at)].join(
        '\n'
      );
      const r = fromPlantUML(dirty);
      expect(shape(r)).toBe(clean);
      expect(
        r.warnings.filter(w => w.severity === 'warning' && w.line === at + 1)
      ).not.toEqual([]);
    }
  });
});
