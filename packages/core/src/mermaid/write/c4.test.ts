import { describe, expect, it } from 'vitest';

import type { DiagramDoc } from '../../model/types';
import { fromMermaid } from '../from-mermaid';
import { expectValidDoc, mermaidFiles } from '../test-helpers';
import { toMermaid } from './to-mermaid';

describe('a C4 corpus file, written out and read back', () => {
  const files = mermaidFiles('c4');

  it('has files to check', () => {
    expect(files.length).toBeGreaterThanOrEqual(4);
  });

  it.each(files)(
    '%s gives the same document under the same header',
    (_, text) => {
      const read = fromMermaid(text);
      const first = expectValidDoc(read);
      const written = toMermaid(first, { type: 'c4' });
      expect(written.type).toBe('c4');
      expect(written.warnings).toEqual([]);
      const again = fromMermaid(written.text);
      expect(expectValidDoc(again)).toEqual(first);
      expect(again.warnings.filter(w => w.severity === 'warning')).toEqual([]);
      if (read.status === 'ok' && again.status === 'ok')
        expect(again.tree.keyword).toBe(read.tree.keyword);
      expect(toMermaid(first, { type: 'c4' }).text).toBe(written.text);
    }
  );
});

describe('a C4 document, written out', () => {
  const write = (doc: Partial<DiagramDoc>) =>
    toMermaid({ version: 1, nodes: [], edges: [], ...doc }, { type: 'c4' });

  it('writes an element by its type, and one with none as a system', () => {
    const w = write({
      nodes: [
        {
          id: 'q',
          label: 'Jobs\n[SQS]\nWaiting work',
          shape: 'queue',
          stereotype: 'external_container_queue',
          style: { color: 'slate' },
        },
        { id: 'plain', label: 'Plain box' },
      ],
    });
    expect(w.text).toBe(
      [
        'C4Container',
        '  ContainerQueue_Ext(q, "Jobs", "SQS", "Waiting work")',
        '  System(plain, "Plain box")',
        '',
      ].join('\n')
    );
    expect(w.warnings.map(x => x.code)).toEqual(['approximate']);
  });

  it('writes sides as the directed relations and keeps the order numbers', () => {
    const w = write({
      nodes: [
        { id: 'a', stereotype: 'system' },
        { id: 'b', stereotype: 'system' },
      ],
      edges: [
        { id: 'link:0', from: 'a', to: 'b', label: '1: Asks', toPort: 'top' },
        {
          id: 'link:1',
          from: 'b',
          to: 'a',
          label: '7: Answers',
          fromHead: 'solid',
        },
      ],
    });
    expect(w.text).toBe(
      [
        'C4Dynamic',
        '  System(a, "")',
        '  System(b, "")',
        '  Rel_D(a, b, "Asks")',
        '  BiRel(b, a, "Answers")',
        '',
      ].join('\n')
    );
    expect(w.warnings.map(x => x.code)).toEqual(['not-reimported']);
  });

  it('writes frames by their type, and hex colours as style calls', () => {
    const w = write({
      nodes: [
        {
          id: 'c',
          label: 'C',
          stereotype: 'container',
          group: 'n',
          style: { fill: '#ffeeee', color: 'teal' },
        },
      ],
      groups: [{ id: 'n', label: 'Server\n[Linux]' }],
    });
    expect(w.text).toBe(
      [
        'C4Deployment',
        '  Deployment_Node(n, "Server", "Linux") {',
        '    Container(c, "C")',
        '  }',
        '  UpdateElementStyle(c, $bgColor="#ffeeee")',
        '',
      ].join('\n')
    );
    expect(w.warnings.map(x => x.code)).toEqual(['dropped']);
  });

  it('renames an alias Mermaid cannot read and quotes what needs it', () => {
    const w = write({
      nodes: [
        {
          id: 'a b',
          label: 'Say "hi"\nline two',
          stereotype: 'person',
          icon: 'user',
        },
      ],
    });
    expect(w.text).toContain('Person(a_b, "Say #quot;hi#quot;", "line two")');
    const again = fromMermaid(w.text);
    if (again.status !== 'ok') throw new Error(again.status);
    expect(again.doc.nodes[0]?.label).toBe('Say "hi"\nline two');
  });
});
