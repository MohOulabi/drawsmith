import { describe, expect, it } from 'vitest';
import { coerceDoc } from '../coerce';
import { fromMermaid } from '../mermaid';
import type { DiagramDoc } from '../model/types';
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
});
