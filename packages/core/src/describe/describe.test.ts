import { describe, expect, it } from 'vitest';
import { coerceDoc } from '../coerce';
import { fromMermaid } from '../mermaid';
import { asRegion } from '../model/as-region';
import type { DiagramDoc, DiagramGroup } from '../model/types';
import { here, listFiles, readText } from '../schema/test-files';
import { describeDoc } from './describe';

function docOf(text: string): DiagramDoc {
  const r = fromMermaid(text);
  if (r.status !== 'ok') throw new Error(`not read: ${r.status}`);
  return r.doc;
}

function corpus(relative: string): DiagramDoc {
  return docOf(readText(here(`../../../../corpus/mermaid/${relative}`)));
}

describe('describeDoc', () => {
  it('reads a flowchart by group, each node with where it leads', () => {
    const d = describeDoc(corpus('flowchart/architecture.mmd'));
    expect(d.title).toBe('Flowchart');
    expect(d.summary).toBe(
      'Flowchart, left to right, with 11 steps, 4 groups and 14 connections.'
    );
    expect(d.lines).toContain('Group Client contains Web app and Mobile app.');
    expect(d.lines).toContain(
      'Orders service leads to Postgres, Redis cache and Event queue (labelled “order.created”).'
    );
    expect(d.nodes.map(n => n.id)).toEqual([
      'W',
      'M',
      'CDN',
      'GW',
      'AUTH',
      'ORD',
      'PAY',
      'NOTIF',
      'PG',
      'RD',
      'Q',
    ]);
    const gw = d.nodes.find(n => n.id === 'GW');
    expect(gw?.text).toBe(
      'API gateway. Leads to Auth service, Orders service and Payments service. From CDN and Mobile app.'
    );
    expect(gw?.next).toEqual(['AUTH', 'ORD', 'PAY']);
    expect(gw?.previous).toEqual(['CDN', 'M']);
    expect(d.more).toBe(0);
    expect(d.text.split('\n')[0]).toBe(d.summary);
  });

  it('reads a sequence diagram message by message, with fragments and notes in place', () => {
    const d = describeDoc(corpus('sequence/checkout-payment.mmd'));
    expect(d.summary).toBe(
      'Sequence diagram with 6 participants, 18 messages, 2 fragments and 2 notes.'
    );
    const at = (s: string) => d.lines.indexOf(s);
    expect(d.lines[0]).toBe(
      'Participants: Customer (a person), Web checkout, Order service, Payment service, Stripe and Kafka.'
    );
    expect(at('1. Customer to Web checkout: Place order.')).toBe(1);
    // The alt starts with message 10; the note over Customer and Stripe has
    // its row before that message, inside the alt.
    const start = at('Start of alternatives: payment succeeded.');
    const note = at(
      "Note over Customer and Stripe: The customer completes the 3-D Secure challenge in the bank's iframe."
    );
    const tenth = at(
      '10. Stripe sends without waiting to Payment service: webhook payment_intent.succeeded.'
    );
    expect(start).toBeGreaterThan(
      at('9. Web checkout to Stripe: confirmCardPayment(client_secret).')
    );
    expect(start).toBeLessThan(note);
    expect(note).toBeLessThan(tenth);
    expect(at('Else card declined.')).toBeLessThan(
      at(
        '14. Stripe sends without waiting to Payment service: webhook payment_intent.payment_failed.'
      )
    );
    expect(at('End of alternatives.')).toBe(
      at(
        '17. Web checkout replies to Customer: Show decline reason and retry button.'
      ) + 1
    );
    expect(d.nodes.slice(0, 6).map(n => n.name)).toEqual([
      'Customer',
      'Web checkout',
      'Order service',
      'Payment service',
      'Stripe',
      'Kafka',
    ]);
  });

  it('reads class and ER boxes with their rows and relations', () => {
    const c = describeDoc(corpus('class/library-lending.mmd'));
    expect(c.summary).toBe(
      'Class diagram with 7 classes, 7 relations and 2 notes.'
    );
    expect(c.lines).toContain(
      'Title: fields +String isbn; +String title; +String author; +int publicationYear. Title is composed of Copy (“has”), 1 to 1..*.'
    );
    expect(c.lines).toContain(
      'Note on Loan: Fine is 1 SAR per day after dueOn.'
    );
    // A note's dashed line is not a relation.
    expect(c.nodes.find(n => n.id === 'Loan')?.previous).toEqual(['Member']);

    const e = describeDoc(corpus('er/saas-billing.mmd'));
    expect(e.summary).toBe(
      'Entity relationship diagram with 11 entities and 12 relationships.'
    );
    expect(e.lines[0]).toContain(
      'ORGANIZATION owns WORKSPACE, exactly one to zero or many.'
    );
    expect(e.lines[0]).toContain('attributes PK id uuid; name string;');
  });

  it('reads inheritance from the side that inherits', () => {
    const d = describeDoc(
      docOf('classDiagram\n  Animal <|-- Dog\n  Shape <|.. Circle')
    );
    expect(d.lines).toContain('Dog inherits from Animal.');
    expect(d.lines).toContain('Circle implements Shape.');
  });

  it('reads a state diagram with its start, end and composite states', () => {
    const d = describeDoc(corpus('state/order-lifecycle.mmd'));
    expect(d.lines[0]).toBe('Start goes to Draft.');
    expect(d.lines).toContain(
      'PendingPayment goes to Paid on “payment captured” and Cancelled on “timeout 30 min”.'
    );
    expect(d.lines).toContain(
      'Composite state Fulfilment contains Start of Fulfilment, Picking, Packing, AwaitingCourier and End of Fulfilment.'
    );
    expect(d.lines).toContain('The Fulfilment state goes to Shipped.');
  });

  it('keeps a huge diagram short and says how much more there is', () => {
    const lines = Array.from(
      { length: 400 },
      (_, i) => `  n${i} --> n${i + 1}`
    );
    const d = describeDoc(docOf(`flowchart TD\n${lines.join('\n')}`), {
      maxLines: 20,
    });
    expect(d.lines).toHaveLength(20);
    expect(d.more).toBe(380);
    expect(d.text.endsWith('And 380 more lines.')).toBe(true);
    // Every node can still be visited.
    expect(d.nodes).toHaveLength(401);
  });

  it('names a node by its id only when it has no label', () => {
    const { doc } = coerceDoc({
      nodes: [{ id: 'a', label: 'Alpha' }, { id: 'b' }],
      edges: [{ from: 'a', to: 'b' }],
    });
    expect(describeDoc(doc).lines).toEqual(['Alpha leads to b.']);
  });

  it('describes every corpus diagram and document, the same way twice', () => {
    const root = here('../../../../corpus');
    const files = [
      ...listFiles(`${root}/mermaid`, '.mmd').map(f => {
        const r = fromMermaid(readText(f));
        return r.status === 'ok' ? r.doc : null;
      }),
      ...listFiles(`${root}/json`, '.json').map(
        f => coerceDoc(JSON.parse(readText(f))).doc
      ),
    ].filter((d): d is DiagramDoc => d !== null);
    expect(files.length).toBeGreaterThan(60);
    for (const doc of files) {
      const a = describeDoc(doc);
      expect(a.summary.length).toBeGreaterThan(10);
      expect(a.text).toBe(describeDoc(doc).text);
      // Every line is a sentence, and no line names a bare generated id.
      for (const line of a.lines) {
        expect(line).toMatch(/[.!?…:]$/);
        expect(line).not.toMatch(/\b(link|message|fragment|note):\d/);
      }
    }
  });

  it('never throws on an empty or odd document', () => {
    expect(describeDoc(coerceDoc({}).doc).summary).toBe(
      'Flowchart with 0 steps and 0 connections.'
    );
    expect(() =>
      describeDoc(
        coerceDoc({
          kind: 'sequence',
          nodes: [{ id: 'n', shape: 'note', label: 'alone' }],
          edges: [],
        }).doc
      )
    ).not.toThrow();
  });

  it('says a board column by column, each with its cards in order', () => {
    const doc = docOf(
      'kanban\n  todo[To do]\n    a[First]\n    b[Second]\n  done[Done]'
    );
    expect(describeDoc(doc).lines).toEqual([
      'Row board holds, in order, the To do column and the Done column.',
      'Column To do holds, in order, First and Second.',
      'Column Done holds nothing.',
    ]);
    // A place written on a card is said to be ignored.
    const placed: DiagramDoc = {
      ...doc,
      nodes: doc.nodes.map(n => (n.id === 'b' ? { ...n, x: 10, y: 20 } : n)),
    };
    expect(describeDoc(placed).lines.at(-1)).toBe(
      'Places given to the members of a column or row are ignored: the column or row places them in order.'
    );
  });

  it('says how far a turned node is turned, in its line and its own text', () => {
    const doc = coerceDoc({
      version: 1,
      nodes: [
        { id: 'a', label: 'Start' },
        { id: 'b', label: 'Tilted', angle: 30 },
        { id: 'c', label: 'Alone', angle: 1 },
        { id: 'd', label: 'Bar', shape: 'bar', angle: 90 },
      ],
      edges: [{ id: 'ab', from: 'a', to: 'b' }],
    }).doc;
    const said = describeDoc(doc);
    expect(said.lines).toEqual([
      'Start leads to Tilted.',
      'Tilted is turned 30 degrees.',
      'Alone is turned 1 degree.',
      'Bar.',
    ]);
    expect(said.nodes.find(n => n.id === 'b')?.text).toBe(
      'Tilted. Turned 30 degrees. From Start.'
    );
    // A mind map places its topics upright, so nothing is said.
    const map = coerceDoc({ ...doc, kind: 'mindmap' }).doc;
    expect(describeDoc(map).text).not.toContain('turned');
  });

  it('says how a node is mirrored, beside its turn', () => {
    const doc = coerceDoc({
      version: 1,
      nodes: [
        { id: 'a', label: 'Wide', flipX: true },
        { id: 'b', label: 'Tall', flipY: true, angle: 30 },
        { id: 'c', label: 'Both', flipX: true, flipY: true },
        { id: 'd', label: 'Words', shape: 'text', flipX: true },
        { id: 'e', label: 'Plain', flipX: false },
      ],
      edges: [],
    }).doc;
    expect(describeDoc(doc).lines).toEqual([
      'Wide is mirrored left to right.',
      'Tall is mirrored top to bottom and turned 30 degrees.',
      'Both is mirrored both ways.',
      'Words.',
      'Plain.',
    ]);
    expect(describeDoc(doc).nodes.find(n => n.id === 'b')?.text).toBe(
      'Tall. Mirrored top to bottom and turned 30 degrees.'
    );
  });

  describe('regions', () => {
    const map = docOf('mindmap\n  Plans\n    Soon\n    Later\n');
    const seq = docOf(
      'sequenceDiagram\n  Alice->>Bob: Hi\n  Bob-->>Alice: Hello\n'
    );

    it('tells a mind map on a canvas of its own as the mind map', () => {
      const region = asRegion(map);
      const said = describeDoc(region);
      const whole = describeDoc(map);
      expect(said.title).toBe('Mind map');
      expect(said.summary).toBe(whole.summary);
      expect(said.lines).toEqual(whole.lines);
      expect(said.nodes.map(n => n.id)).toEqual(whole.nodes.map(n => n.id));
    });

    it('tells every corpus mind map and sequence diagram the same as a region', () => {
      const files = [
        ...listFiles(here('../../../../corpus/mermaid/sequence'), '.mmd'),
        ...listFiles(here('../../../../corpus/mermaid/mindmap'), '.mmd'),
      ];
      expect(files.length).toBeGreaterThan(4);
      for (const file of files) {
        const read = fromMermaid(readText(file));
        if (read.status !== 'ok') continue;
        const whole = describeDoc(read.doc);
        const region = describeDoc(asRegion(read.doc));
        expect(region.summary).toBe(whole.summary);
        expect(region.lines).toEqual(whole.lines);
      }
    });

    it('tells the canvas, then each region by what it is', () => {
      const one = asRegion(map);
      const two = asRegion(seq);
      const mixed: DiagramDoc = {
        ...one,
        groups: [
          ...(one.groups ?? []),
          {
            ...(two.groups?.[0] as DiagramGroup),
            id: 'region:2',
            label: 'Login',
          },
        ],
        nodes: [
          ...one.nodes,
          ...two.nodes.map(n => ({ ...n, group: 'region:2' })),
          { id: 'free', label: 'Note to self', x: 600, y: 0 },
        ],
        edges: [
          ...one.edges,
          ...two.edges,
          { id: 'link', from: 'free', to: one.nodes[0]?.id as string },
        ],
      };
      const said = describeDoc(mixed);
      expect(said.title).toBe('Diagram');
      expect(said.summary).toBe(
        'Diagram with 1 shape, 1 connection, a mind map and a sequence diagram.'
      );
      expect(said.lines[0]).toBe('Note to self leads to Plans.');
      expect(said.lines).toContain(describeDoc(map).summary);
      expect(said.lines).toContain(
        'Sequence diagram “Login” with 2 participants and 2 messages.'
      );
      expect(said.lines).toContain('1. Alice to Bob: Hi.');
      expect(said.nodes.map(n => n.id)).toContain('Alice');
    });
  });
});

describe('a hidden region', () => {
  it('is not told, and nor is a line to what it hides', () => {
    const map = asRegion(docOf('mindmap\n  Root\n    Alpha\n'));
    const region = map.groups?.[0] as DiagramGroup;
    const doc: DiagramDoc = {
      ...map,
      groups: [{ ...region, hidden: true }],
      nodes: [
        ...map.nodes.map(n => ({ ...n, hidden: true })),
        { id: 'free', label: 'Free', x: 0, y: 0 },
      ],
      edges: [
        ...map.edges.map(e => ({ ...e, hidden: true })),
        { id: 'in', from: 'free', to: map.nodes[0]?.id ?? '' },
      ],
    };
    const said = describeDoc(doc);
    expect(said.text).not.toMatch(/mind map/i);
    expect(said.text).not.toContain('Root');
  });
});

describe('timelines and user journeys described', () => {
  it('tells a timeline by its sections, periods and events', () => {
    const d = describeDoc(
      docOf('timeline\n  title Plan\n  1999 : a\n  section S\n    2000 : b : c')
    );
    expect(d.title).toBe('Timeline');
    expect(d.summary).toBe('Timeline with 4 events, 1 section and 2 periods.');
    expect(d.lines).toEqual([
      'Plan.',
      'Period 1999 holds a.',
      'Section S holds the 2000 period.',
      'Period 2000 holds, in order, b and c.',
    ]);
    // Known by its form, read from nowhere.
    const { notation: _, ...plain } = docOf('timeline\n  1999 : a');
    expect(describeDoc(plain).title).toBe('Timeline');
  });

  it('tells a user journey by its stages and tasks', () => {
    const d = describeDoc(docOf('journey\n  section Morning\n    Tea: 5: Me'));
    expect(d.summary).toBe('User journey with 1 task and 1 stage.');
    expect(d.lines).toEqual(['Stage Morning holds Tea 5/5 Me.']);
  });
});
