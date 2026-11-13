import { describe, expect, it } from 'vitest';

import type { FromMermaidResult } from './from-mermaid';
import { fromMermaid } from './from-mermaid';
import { meanings, mermaidFiles } from './test-helpers';

/* A line that is not a statement of the diagram's type (prose from a chat
   reply, another type's syntax, junk) must be reported and must change
   nothing: inserted after the header or at the end of a clean corpus file,
   the document keeps exactly the clean file's nodes, edges and groups. */

/** [what it is, the line, the folders it is garbage for] */
const GARBAGE: [string, string, string[]][] = [
  ['prose', 'Here is the diagram you asked for:', ['class', 'er', 'state']],
  ['prose', 'I hope this helps!', ['class', 'er', 'state']],
  [
    'prose',
    'Note that the arrows show the direction of data flow.',
    ['class', 'er', 'state'],
  ],
  [
    'prose with an arrow',
    '1. The user then logs in -> consents to the scopes',
    ['class', 'er', 'state'],
  ],
  [
    'prose with arrows',
    'The user --> logs in and then --> leaves',
    ['class', 'er', 'state'],
  ],
  ['brackets', 'this is not mermaid ))) {{', ['class', 'er', 'state']],
  ['an ER line', 'CUSTOMER ||--o{ ORDER : places', ['class', 'state']],
  ['a state line', '[*] --> Idle', ['class', 'er']],
  ['a state line', 'Idle --> [*] : done', ['class', 'er']],
  ['a sequence line', 'Alice->>Bob: Hello Bob', ['class', 'er', 'state']],
  ['a class line', 'Animal <|-- Dog', ['er', 'state']],
  ['a flowchart line', 'A[Start] --> B{Is it ok?}', ['class', 'er', 'state']],
  ['unbalanced', 'A[unclosed --> B', ['class', 'er', 'state']],
  ['unbalanced', 'foo((bar]', ['class', 'er', 'state']],
  ['unbalanced', '"never closed', ['class', 'er', 'state']],
  ['a stray close', '}', ['class', 'er', 'state']],
  ['a stray end', 'end', ['class', 'state']],
  ['binary junk', '\u0000\u0001\u0002\u0003��\u0007', ['class', 'er', 'state']],
  [
    'long prose',
    'lorem ipsum dolor sit amet '.repeat(4000),
    ['class', 'er', 'state'],
  ],
  ['long dashes', 'A -- '.repeat(20_000), ['class', 'er', 'state']],
];

function shape(r: FromMermaidResult): string {
  return r.status === 'ok' ? JSON.stringify([...meanings(r.doc)]) : r.status;
}

describe('a garbage line in a clean file', { timeout: 60_000 }, () => {
  const cases: [string, string, string, string][] = [];
  for (const folder of ['class', 'er', 'state'])
    for (const [path, text] of mermaidFiles(folder))
      for (const [what, line, folders] of GARBAGE)
        if (folders.includes(folder)) cases.push([path, what, line, text]);

  it.each(cases)('%s, with %s, changes nothing', (_, __, line, text) => {
    const clean = shape(fromMermaid(text));
    const lines = text.replace(/\n$/, '').split('\n');
    for (const at of [1, lines.length]) {
      const dirty = [...lines.slice(0, at), line, ...lines.slice(at)].join(
        '\n'
      );
      const r = fromMermaid(dirty);
      expect(shape(r)).toBe(clean);
      expect(
        r.warnings.filter(w => w.severity === 'warning' && w.line === at + 1)
      ).not.toEqual([]);
    }
  });
});
