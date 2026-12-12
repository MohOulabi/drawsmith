import { coerceDoc } from '@drawsmith/core';
import { describe, expect, it } from 'vitest';
import { blastRadius } from '../data/graph';
import { snapshotAt } from '../data/health';
import { CALLS, callId, SERVICES, TEAMS, ZONES } from '../data/system';
import {
  buildDocument,
  busiestCalls,
  placeFrom,
  servicesIn,
  weightOf,
} from './document';
import { ATLAS, arrange } from './layout';
import { marksFor } from './marks';

describe('buildDocument', () => {
  it('puts every service and every call on the team view', () => {
    const doc = buildDocument('team');
    expect(doc.nodes).toHaveLength(SERVICES.length);
    expect(doc.edges).toHaveLength(CALLS.length);
    expect(doc.groups?.map(g => g.id)).toEqual(TEAMS.map(t => `team:${t.id}`));
    expect(doc.layout).toBe(ATLAS);
  });

  it('frames the zone view by zone', () => {
    const doc = buildDocument('zone');
    expect(doc.groups?.map(g => g.id)).toEqual(ZONES.map(z => `zone:${z.id}`));
    for (const node of doc.nodes) {
      const service = SERVICES.find(s => s.id === node.id);
      expect(node.group).toBe(`zone:${service?.zone}`);
    }
  });

  it('gives a valid document that needs no repair', () => {
    for (const view of ['team', 'zone'] as const) {
      const doc = buildDocument(view);
      expect(coerceDoc(doc).doc).toEqual(doc);
    }
  });

  it('weighs each line by its traffic', () => {
    const doc = buildDocument('team');
    const busiest = CALLS.reduce((a, b) => (b.rps > a.rps ? b : a));
    const quietest = CALLS.reduce((a, b) => (b.rps < a.rps ? b : a));
    const width = (id: string) =>
      doc.edges.find(e => e.id === id)?.style?.strokeWidth ?? 0;
    expect(width(callId(busiest))).toBeGreaterThan(width(callId(quietest)));
    expect(weightOf(10)).toBe(1);
    expect(weightOf(5000)).toBeCloseTo(3.5);
  });

  it('picks the busiest calls by traffic', () => {
    const busy = busiestCalls(CALLS, 3);
    const top = [...CALLS].sort((a, b) => b.rps - a.rps).slice(0, 3);
    expect(busy).toEqual(new Set(top.map(callId)));
  });
});

describe('the unhealthy view', () => {
  it('shows the unwell services and their direct neighbours only', () => {
    const unwell = new Set(['ledger']);
    const shown = new Set(servicesIn('unhealthy', { unwell }).map(s => s.id));
    const near = CALLS.filter(c => c.from === 'ledger' || c.to === 'ledger');
    const expected = new Set(['ledger', ...near.flatMap(c => [c.from, c.to])]);
    expect(shown).toEqual(expected);
  });

  it('keeps only the frames something stands in', () => {
    const doc = buildDocument('unhealthy', { unwell: new Set(['ledger']) });
    const used = new Set(doc.nodes.map(n => n.group));
    expect(doc.groups?.every(g => used.has(g.id))).toBe(true);
    expect(doc.edges.every(e => doc.nodes.some(n => n.id === e.from))).toBe(
      true
    );
  });

  it('is empty when nothing is unwell', () => {
    expect(buildDocument('unhealthy').nodes).toEqual([]);
  });
});

describe('the layout', () => {
  it('places every node, and no two cards on top of each other', () => {
    const doc = arrange(buildDocument('team'));
    const boxes = doc.nodes.map(n => ({
      x: n.x ?? Number.NaN,
      y: n.y ?? Number.NaN,
      w: n.w ?? 0,
      h: n.h ?? 0,
    }));
    for (const box of boxes) {
      expect(Number.isFinite(box.x) && Number.isFinite(box.y)).toBe(true);
    }
    for (let i = 0; i < boxes.length; i++)
      for (let j = i + 1; j < boxes.length; j++) {
        const a = boxes[i];
        const b = boxes[j];
        const apart =
          a.x + a.w <= b.x ||
          b.x + b.w <= a.x ||
          a.y + a.h <= b.y ||
          b.y + b.h <= a.y;
        expect(apart).toBe(true);
      }
  });

  it('keeps a frame’s callers to the left of what they call', () => {
    const doc = arrange(buildDocument('team'));
    const at = new Map(doc.nodes.map(n => [n.id, n]));
    for (const edge of doc.edges) {
      const from = at.get(edge.from);
      const to = at.get(edge.to);
      if (!from || !to || from.group !== to.group) continue;
      const back = CALLS.some(c => c.from === edge.to && c.to === edge.from);
      if (!back) expect(from.x ?? 0).toBeLessThan(to.x ?? 0);
    }
  });

  it('writes the drawn places back into the document', () => {
    const doc = buildDocument('zone');
    const geometry = {
      nodes: doc.nodes.map((n, i) => ({
        id: n.id,
        x: i * 10.4,
        y: 5.6,
        w: 1,
        h: 1,
      })),
    };
    const placed = placeFrom(doc, geometry as never);
    expect(placed.nodes[1]).toMatchObject({ x: 10, y: 6 });
  });
});

describe('marksFor', () => {
  const doc = buildDocument('team');

  it('marks a picked service, and with the blast radius fades the rest', () => {
    const snapshot = snapshotAt(0);
    const marks = marksFor({ doc, snapshot, picked: 'ledger-db', blast: true });
    expect(marks['ledger-db']).toContain('picked');
    const reach = blastRadius('ledger-db');
    for (const node of doc.nodes) {
      const dim = (marks[node.id] ?? '').split(' ').includes('dim');
      expect(dim).toBe(!reach.services.has(node.id));
    }
  });

  it('colours a line by the health of what it calls', () => {
    for (let tick = 0; tick < 60; tick++) {
      const snapshot = snapshotAt(tick);
      const marks = marksFor({ doc, snapshot });
      for (const edge of doc.edges) {
        const status = snapshot.readings.get(edge.to)?.status;
        const words = (marks[edge.id] ?? '').split(' ');
        expect(words.includes('failing')).toBe(status === 'down');
        expect(words.includes('strained')).toBe(status === 'degraded');
      }
    }
  });
});
