// A sheet of every colour on every kind of element: a handful of small
// diagrams, each drawn once per palette key and once per hex colour a
// document might carry, with every node, frame, edge and fragment in that
// colour, and the first few again with the colour as every solid fill.
// The contrast check reads it beside the corpus.
import { fromMermaid } from '../../../src/mermaid/index.ts';
import { PALETTE_KEYS } from '../../../src/model/constants.ts';
import type {
  Color,
  DiagramDoc,
  HexColor,
  NodeStyle,
} from '../../../src/model/types.ts';

const FLOW = `flowchart LR
  subgraph outer [Outer frame title]
    subgraph inner [Inner frame title]
      a[Plain node] -->|edge label| b([Rounded node])
    end
    c{Decision} -.->|dashed label| d[(Database)]
  end
  b --> c
  e>Flag node] --- f((Circle))
  g[[Subroutine]] --> h{{Hexagon}}`;

const COLLAPSED = `flowchart LR
  subgraph box [Collapsed group title]
    a[Inside] --> b[Also inside]
  end
  c[Outside] --> box`;

const CLASS = `classDiagram
  class Animal {
    <<interface>>
    +String name
    +move(int metres) void
  }
  class Dog {
    +bark() void
  }
  Animal <|-- Dog : extends
  note for Dog "A class note"`;

const ER = `erDiagram
  CUSTOMER ||--o{ ORDER : places
  CUSTOMER {
    string id PK
    string name
  }
  ORDER {
    int id PK
    string customer FK
    int total
  }`;

const SEQUENCE = `sequenceDiagram
  actor U as User
  participant A as Service
  participant B as Store
  U->>A: request
  rect rgb(200, 220, 255)
    A->>B: inside a band
  end
  alt cached
    A-->>U: hit
  else miss
    A->>B: read
    B-->>A: rows
  end
  loop every minute
    A->>A: tick
  end
  opt rarely
    A->>B: tidy
  end
  Note over A,B: a note across two
  Note right of B: a note beside`;

const STATE = `stateDiagram-v2
  [*] --> Idle
  state Busy {
    [*] --> Working
    Working --> Done: finish
  }
  Idle --> Busy: start
  note right of Idle: a state note`;

const MINDMAP = `mindmap
  root((Root))
    One
      One a
    Two
      Two a
    Three
    Four
    Five
    Six
    Seven
    Eight`;

/** Hex colours a document may carry: light, mid, dark and saturated. */
export const SHEET_HEX: readonly HexColor[] = [
  '#f2c94c',
  '#7f7f7f',
  '#1e3a5f',
  '#e03131',
  '#20c997',
];

function read(text: string): DiagramDoc {
  const r = fromMermaid(text);
  if (r.status !== 'ok') throw new Error(`sheet diagram not read: ${text}`);
  return r.doc;
}

/** Every node, frame, edge and fragment of `doc` in colour `c`; a band's
 *  own fill is taken off so its tint is the colour's. */
function recolour(doc: DiagramDoc, c: Color): DiagramDoc {
  return {
    ...doc,
    nodes: doc.nodes.map(n => {
      const { fill: _fill, ...style } = n.style ?? {};
      return { ...n, style: { ...style, color: c } };
    }),
    edges: doc.edges.map(e => ({ ...e, style: { ...e.style, color: c } })),
    groups: doc.groups?.map(g => ({
      ...g,
      style: { ...g.style, color: c },
    })),
  };
}

/** The same with the colour as a solid fill of every node and frame. */
function filled(doc: DiagramDoc, c: Color): DiagramDoc {
  const d = recolour(doc, c);
  return {
    ...d,
    nodes: d.nodes.map(n => ({ ...n, style: { ...n.style, fill: c } })),
    groups: d.groups?.map(g => ({ ...g, style: { ...g.style, fill: c } })),
  };
}

/** Labels and hollow heads on the backdrop itself, and a frame on it. */
const ON_BACKDROP = `flowchart LR
  a[Start] -->|on the backdrop| b([Next])
  b -.->|dashed on it| c{Check}
  c --o|round end| f((Round))
  subgraph inner [A frame on it]
    d[Inside] -->|in the frame| e[(Store)]
  end
  c --> d`;

const FLOW_DOC: DiagramDoc = read(ON_BACKDROP);

/** `doc` drawn over one large backdrop that covers all of it. */
function onBackdrop(doc: DiagramDoc, style: NodeStyle): DiagramDoc {
  return {
    ...doc,
    nodes: [
      {
        id: 'backdrop',
        x: -2000,
        y: -2000,
        w: 6000,
        h: 6000,
        backdrop: true,
        style,
      },
      ...doc.nodes,
    ],
  };
}

/** The sheet's diagrams, by name. */
export function sheetDocs(): { name: string; doc: DiagramDoc }[] {
  const templates: [string, DiagramDoc][] = [
    ['flowchart', read(FLOW)],
    [
      'collapsed',
      (() => {
        const d = read(COLLAPSED);
        return {
          ...d,
          groups: d.groups?.map(g => ({ ...g, collapsed: true })),
        };
      })(),
    ],
    ['class', read(CLASS)],
    ['er', read(ER)],
    ['sequence', read(SEQUENCE)],
    ['state', read(STATE)],
  ];
  const out: { name: string; doc: DiagramDoc }[] = [
    { name: 'sheet/mindmap', doc: read(MINDMAP) },
  ];
  const colours = [...PALETTE_KEYS, ...SHEET_HEX];
  for (const [name, doc] of templates) {
    out.push({ name: `sheet/${name}`, doc });
    for (const c of colours)
      out.push({ name: `sheet/${name}/${c}`, doc: recolour(doc, c) });
  }
  /* Backdrops under a flowchart: in each colour's own tint, as a solid
     fill, and translucent hex fills, with edge labels, hollow heads and a
     frame on them. */
  for (const c of colours) {
    out.push({
      name: `sheet/backdrop/${c}`,
      doc: onBackdrop(FLOW_DOC, { color: c }),
    });
    out.push({
      name: `sheet/backdrop/filled/${c}`,
      doc: onBackdrop(FLOW_DOC, { color: c, fill: c }),
    });
  }
  for (const c of SHEET_HEX)
    for (const alpha of ['40', 'a0'])
      out.push({
        name: `sheet/backdrop/glass/${c}${alpha}`,
        doc: onBackdrop(FLOW_DOC, { fill: `${c}${alpha}` as HexColor }),
      });
  /* Solid fills on the kinds whose text sits on a node or a frame. */
  for (const [name, doc] of templates.slice(0, 3))
    for (const c of colours)
      out.push({ name: `sheet/${name}/filled/${c}`, doc: filled(doc, c) });
  return out;
}
