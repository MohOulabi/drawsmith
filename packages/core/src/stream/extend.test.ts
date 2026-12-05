import { describe, expect, it } from 'vitest';
import { coerceDoc } from '../coerce';
import { fromDrawio } from '../drawio';
import { fromMermaid } from '../mermaid';
import { CORPUS } from '../mermaid/test-helpers';
import { toMermaid } from '../mermaid/write';
import type { DiagramDoc, DiagramEdge, Id } from '../model/types';
import { applyOps } from '../ops/apply';
import type { Op } from '../ops/types';
import { fromPlantUML } from '../plantuml';
import { listFiles, readText } from '../schema/test-files';
import { type ExtendWarning, startExtend } from './extend';
import { mergeArriving, startBase } from './merge';

// A second answer that adds to what is on the canvas: what it repeats of
// the canvas the writing opened on refers to it, and only the rest is
// added.

function apply(doc: DiagramDoc, ops: readonly Op[]): DiagramDoc {
  const r = applyOps(doc, ops);
  if (!r.ok) throw new Error(JSON.stringify(r));
  return r.doc;
}

/** A writing that extends `opening`, read line by line as the text
 *  arrives, with a person's edits between reads. */
function extending(
  opening: DiagramDoc,
  names?: Record<string, string>,
  mermaid = true
) {
  let canvas = opening;
  let base = startBase(opening);
  const ext = startExtend(opening, { names, mermaid });
  let warnings: ExtendWarning[] = [];
  const added: Id[] = [];
  const merge = (arriving: DiagramDoc) => {
    const at = ext.refer(base, arriving);
    warnings = at.warnings;
    const r = mergeArriving(canvas, at.doc, at.base, {
      held: new Set(),
      named: new Set(),
    });
    base = r.base;
    added.push(...r.added);
    canvas = apply(canvas, r.ops);
  };
  return {
    get canvas() {
      return canvas;
    },
    get warnings() {
      return warnings;
    },
    added,
    /** Reads `text` as it arrives, a line at a time, then whole. */
    write(text: string) {
      const lines = text.split('\n');
      for (let i = 1; i <= lines.length; i++) {
        const r = fromMermaid(lines.slice(0, i).join('\n'), {
          streaming: true,
        });
        if (r.status === 'ok') merge(r.doc);
      }
      const r = fromMermaid(text);
      if (r.status === 'ok') merge(r.doc);
    },
    merge,
    edit(ops: Op[]) {
      canvas = apply(canvas, ops);
    },
  };
}

function read(text: string): DiagramDoc {
  const r = fromMermaid(text);
  if (r.status !== 'ok') throw new Error(r.status);
  return r.doc;
}

const edge = (doc: DiagramDoc, id: Id) =>
  doc.edges.find(e => e.id === id) as DiagramEdge;

describe('the walks', () => {
  it('a flowchart a person changed: three lines are references, a database and its line are added', () => {
    const opening0 = read(
      'flowchart LR\n  A --> B\n  B --> C\n  C --> D\n  D --> A\n'
    );
    // The person deleted link:1, bent link:2 and placed link:3's label.
    const opening = apply(opening0, [
      { op: 'remove', id: 'link:1' },
      {
        op: 'update',
        id: 'link:2',
        set: { waypoints: [{ x: 10, y: 20 }] },
      },
      { op: 'update', id: 'link:3', set: { labelAt: 0.3 } },
    ]);
    const sent = toMermaid(opening).text;
    const w = extending(opening);
    w.write(`${sent}  DB[(Database)]\n  C --> DB\n`);
    expect(w.canvas.nodes.map(n => n.id)).toEqual(['A', 'B', 'C', 'D', 'DB']);
    expect(w.canvas.edges).toHaveLength(4);
    expect(edge(w.canvas, 'link:2').waypoints).toEqual([{ x: 10, y: 20 }]);
    expect(edge(w.canvas, 'link:3').labelAt).toBe(0.3);
    expect(w.canvas.edges.find(e => e.to === 'DB')?.from).toBe('C');
    expect(w.warnings).toEqual([]);
  });

  it('a line a person drew is a reference, named or counted', () => {
    const drawn = (opening: DiagramDoc) =>
      apply(opening, [
        { op: 'add', edge: { id: 'e1', from: 'A', to: 'C' } },
      ] as Op[]);
    for (const opening of [
      drawn(read('flowchart LR\n  A --> B\n  B --> C\n')),
      drawn(read('stateDiagram-v2\n  A --> B\n  B --> C\n')),
    ]) {
      const w = extending(opening);
      w.write(toMermaid(opening).text);
      expect(w.added).toEqual([]);
      expect(w.canvas).toEqual(opening);
    }
  });

  it('a sequence diagram, one message inserted near the top: it is added after the message before it, and a renamed message is untouched', () => {
    const opening0 = read(
      'sequenceDiagram\n  A->>B: order\n  B->>C: charge\n  C-->>B: charged\n  B-->>A: placed\n  loop retries\n    B->>C: charge\n  end\n'
    );
    // The person renamed the reply to the shop.
    const opening = apply(opening0, [
      { op: 'update', id: 'message:3', set: { label: 'order placed' } },
    ]);
    const sent = toMermaid(opening).text;
    expect(sent).toContain('order placed');
    const answer = sent.replace(
      '  A->>B: order\n',
      '  A->>B: order\n  B->>B: check stock\n'
    );
    const w = extending(opening);
    w.write(answer);
    const messages = w.canvas.edges.map(e => [e.id, e.label]);
    expect(messages).toEqual([
      ['message:0', 'order'],
      ['e1', 'check stock'],
      ['message:1', 'charge'],
      ['message:2', 'charged'],
      ['message:3', 'order placed'],
      ['message:4', 'charge'],
    ]);
    // The loop still holds its one message, counted past the new one.
    expect(
      w.canvas.nodes.find(n => n.id === 'fragment:0')?.messageRange
    ).toEqual({ from: 5, to: 5 });
    expect(w.added).toEqual(['e1']);
    expect(w.warnings).toEqual([]);
  });

  it('a reply is never taken for its request', () => {
    const opening = read('sequenceDiagram\n  A->>B: ask\n');
    const w = extending(opening);
    w.write('sequenceDiagram\n  A->>B: ask\n  B-->>A: ask\n');
    expect(w.canvas.edges.map(e => [e.from, e.to])).toEqual([
      ['A', 'B'],
      ['B', 'A'],
    ]);
  });

  it('a mind map: topics are matched by their parent, label and turn, and a new one lands under its parent', () => {
    const opening0 = read(
      'mindmap\n  root((Plan))\n    Goals\n      Growth\n    Risks\n      Cost\n      Cost\n'
    );
    // The person renamed a topic and deleted the first of two equal ones.
    const opening = apply(opening0, [
      { op: 'update', id: 'node:1', set: { label: 'Aims' } },
      { op: 'remove', id: 'node:4' },
    ]);
    const sent = toMermaid(opening).text;
    const w = extending(opening);
    w.write(`${sent}      Delay\n`);
    expect(w.added).toHaveLength(2);
    const added = w.canvas.nodes.find(n => n.label === 'Delay');
    const risks = w.canvas.nodes.find(n => n.label === 'Risks');
    expect(w.canvas.edges.find(e => e.to === added?.id)?.from).toBe(risks?.id);
    expect(w.canvas.nodes.filter(n => n.label === 'Cost')).toHaveLength(1);
    expect(w.canvas.nodes.find(n => n.id === 'node:1')?.label).toBe('Aims');
    expect(w.warnings).toEqual([]);
  });

  it('timelines are not matched: it is said, and the answer lands beside', () => {
    const opening = read('timeline\n  2024 : Founded\n');
    const w = extending(opening);
    w.write(toMermaid(opening).text);
    expect(w.warnings.map(x => x.code)).toEqual(['extend-not-matched']);
  });

  it('a diagram read from draw.io: through the names, one box and one line are added', () => {
    const opening: DiagramDoc = {
      version: 1,
      nodes: [1, 2, 3, 4, 5].map(i => ({ id: `node:${i}`, label: `N${i}` })),
      edges: [
        { id: 'edge:1', from: 'node:1', to: 'node:2' },
        { id: 'edge:2', from: 'node:2', to: 'node:3' },
        { id: 'edge:3', from: 'node:3', to: 'node:4' },
        { id: 'edge:4', from: 'node:4', to: 'node:5' },
      ],
      notation: { name: 'drawio' },
    };
    const { text, names } = toMermaid(opening);
    expect(names?.['node:3']).toBe('node_3');
    const w = extending(opening, names);
    w.write(`${text}  Cache[Cache] --> node_3\n`);
    expect(w.canvas.nodes).toHaveLength(6);
    expect(w.canvas.edges).toHaveLength(5);
    expect(w.canvas.edges.at(-1)).toMatchObject({
      from: 'Cache',
      to: 'node:3',
    });
    // Without the names, every box comes again.
    const plain = extending(opening);
    plain.write(`${text}  Cache[Cache] --> node_3\n`);
    expect(plain.canvas.nodes).toHaveLength(11);
  });

  it('a return arrow is added', () => {
    const opening = read('flowchart LR\n  A --> B\n');
    const w = extending(opening);
    w.write('flowchart LR\n  A --> B\n  B --> A\n');
    expect(w.canvas.edges.map(e => [e.from, e.to])).toEqual([
      ['A', 'B'],
      ['B', 'A'],
    ]);
  });
});

describe('matching', () => {
  it('a box a person adds after the opening is not referred to: the answer’s box of that id is new', () => {
    const opening = read('flowchart LR\n  n1 --> n2\n');
    const w = extending(opening);
    w.edit([{ op: 'add', node: { id: 'n3', label: 'Mine' } }] as Op[]);
    w.write('flowchart LR\n  n1 --> n2\n  n2 --> n3[Database]\n');
    expect(w.canvas.nodes.map(n => n.label ?? n.id).sort()).toEqual([
      'Database',
      'Mine',
      'n1',
      'n2',
    ]);
    const db = w.canvas.nodes.find(n => n.label === 'Database')?.id as Id;
    expect(db).not.toBe('n3');
    expect(w.canvas.edges.at(-1)).toMatchObject({ from: 'n2', to: db });
  });

  it('lines between the same ends are lined up by their labels', () => {
    const opening = read('flowchart LR\n  A -->|x| B\n  A -->|y| B\n');
    const w = extending(opening);
    w.write('flowchart LR\n  A -->|z| B\n  A -->|y| B\n  A -->|x| B\n');
    expect(w.canvas.edges.map(e => [e.id, e.label]).sort()).toEqual([
      ['e1', 'z'],
      ['link:0', 'x'],
      ['link:1', 'y'],
    ]);
  });

  it('a reference the answer changes is left, and counted', () => {
    const opening = read('flowchart LR\n  A[Old] --> B\n');
    const w = extending(opening);
    w.write('flowchart LR\n  A[New] --> B\n  B --> C\n');
    expect(w.canvas.nodes[0]?.label).toBe('Old');
    expect(w.warnings).toMatchObject([
      { code: 'extend-changes-ignored', count: 1 },
    ]);
  });

  it('a frame with no name refers to the frame its members sit in, and a new one holds only what is new', () => {
    const opening = read(
      'flowchart LR\n  subgraph "Team"\n    A --> B\n  end\n'
    );
    const frame = opening.groups?.[0]?.id as Id;
    const w = extending(opening);
    w.write(
      'flowchart LR\n  subgraph "Team"\n    A --> B\n    C\n  end\n  subgraph "Other"\n    A\n  end\n'
    );
    expect(w.canvas.groups?.map(g => g.id)).toEqual([frame]);
    expect(w.canvas.nodes.find(n => n.id === 'C')?.group).toBe(frame);
    expect(w.canvas.nodes.find(n => n.id === 'A')?.group).toBe(frame);
  });

  it('a note is matched by what it is about and its label', () => {
    const opening = read(
      'classDiagram\n  class A\n  class B\n  note for A "first"\n  note for B "first"\n'
    );
    const w = extending(opening);
    w.write(
      'classDiagram\n  class A\n  class B\n  note for B "first"\n  note for A "second"\n'
    );
    const notes = w.canvas.nodes.filter(n => n.shape === 'note');
    expect(notes.map(n => n.label)).toEqual(['first', 'first', 'second']);
  });

  it('in a JSON answer every id is a name', () => {
    const opening = read('flowchart LR\n  A --> B\n');
    const w = extending(opening, undefined, false);
    w.merge({
      ...opening,
      edges: [...opening.edges, { id: 'link:9', from: 'A', to: 'B' }],
    });
    expect(w.canvas.edges.map(e => e.id)).toEqual(['link:0', 'link:9']);
  });
});

/** The documents of every corpus file of a kind whose boxes are named. */
async function corpus(): Promise<[string, DiagramDoc][]> {
  const out: [string, DiagramDoc][] = [];
  for (const folder of [
    'flowchart',
    'messy',
    'architecture',
    'class',
    'er',
    'state',
    'requirement',
    'c4',
    'sequence',
    'mindmap',
  ])
    for (const f of listFiles(`${CORPUS}/mermaid/${folder}`, '.mmd')) {
      const r = fromMermaid(readText(f));
      if (r.status === 'ok') out.push([f.slice(CORPUS.length + 1), r.doc]);
    }
  for (const folder of [
    'flowchart',
    'class',
    'er',
    'state',
    'network',
    'org',
    'tree',
  ])
    for (const f of listFiles(`${CORPUS}/json/${folder}`, '.json'))
      out.push([
        f.slice(CORPUS.length + 1),
        coerceDoc(JSON.parse(readText(f))).doc,
      ]);
  for (const folder of [
    'activity',
    'class',
    'component',
    'deployment',
    'er',
    'state',
    'usecase',
    'sequence',
    'mindmap',
  ])
    for (const f of listFiles(`${CORPUS}/plantuml/${folder}`, '.puml')) {
      const r = fromPlantUML(readText(f));
      if (r.status === 'ok') out.push([f.slice(CORPUS.length + 1), r.doc]);
    }
  for (const f of listFiles(
    `${CORPUS}/../packages/core/src/drawio/fixtures`,
    '.drawio'
  )) {
    const r = await fromDrawio(readText(f));
    if (r.status === 'ok') out.push([f.slice(f.lastIndexOf('/') + 1), r.doc]);
  }
  return out;
}

/** What a file adds because the text cannot say it as the canvas does:
 *  the document's second concurrent region has a start state of its own,
 *  which Mermaid writes as the composite's one `[*]`, so its line is read
 *  back from the first start and is a line the canvas lacks; and a
 *  PlantUML `group` with a name of its own is written as Mermaid's `opt`,
 *  so the fragment read back has other words and is new. */
const KNOWN: Record<string, Id[]> = {
  'mermaid/state/media-player-concurrent.mmd': ['e1'],
  'plantuml/sequence/sign-in-mfa.puml': ['n1'],
};

describe('every corpus file, written back and read again as it arrives', {
  timeout: 120_000,
}, async () => {
  const files = await corpus();

  it('reads enough files', () => {
    expect(files.length).toBeGreaterThan(60);
  });

  it.each(files)('%s adds nothing', (path, opening) => {
    const { text, names, warnings } = toMermaid(opening);
    const w = extending(opening, names);
    w.write(text);
    expect(w.added).toEqual(KNOWN[path] ?? []);
    if (!KNOWN[path]) expect(w.canvas).toBe(opening);
    // A change is said only where the text could not say the canvas as
    // it is.
    if (warnings.length === 0) expect(w.warnings).toEqual([]);
  });

  it.each(files)(
    '%s with one box more adds exactly that box',
    (path, opening) => {
      const { text, type, names } = toMermaid(opening);
      const more: Partial<Record<string, string>> = {
        flowchart: '  zz_new[Added]\n',
        state: '  zz_new : Added\n',
        class: '  class zz_new\n',
        er: '  zz_new {\n    string name\n  }\n',
        architecture: '  service zz_new(server)[Added]\n',
        requirement: '  element zz_new {\n    type: x\n  }\n',
        c4: '  System(zz_new, "Added")\n',
      };
      const line = more[type];
      if (!line) return;
      const w = extending(opening, names);
      w.write(text + line);
      expect(w.added).toEqual([...(KNOWN[path] ?? []), 'zz_new']);
      expect(w.canvas.nodes).toHaveLength(opening.nodes.length + 1);
    }
  );
});
