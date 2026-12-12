/* The kinds checked as a host checks its own, with no browser: every
   move, key, menu row, handle and the text read back. */

import { type Kind, readKindText } from '@drawsmith/core';
import { type TestKindOptions, testKind } from '@drawsmith/core/kind-kit/test';
import { prepareRender, renderDiagram } from '@drawsmith/core/render';
import { beforeAll, describe, expect, it } from 'vitest';
import { CALL, CANVAS, callFlow } from './call-flow';
import { chat, SAMPLE_CHAT } from './chat';
import { SAMPLE_TIMELINE, timeline } from './timeline';

function docOf(text: string, kind: Kind) {
  const read = readKindText(text, [kind]);
  if (!read) throw new Error('the sample did not read');
  return read.doc;
}

describe('the timeline', () => {
  const test = () =>
    testKind(timeline, { doc: docOf(SAMPLE_TIMELINE, timeline) });

  it('passes the standard checks', () => {
    expect(
      test()
        .checks()
        .every(c => c.ok)
    ).toBe(true);
  });

  it('moves an event to another turn by a drag', () => {
    const t = test();
    const before = t.drawn().boxes.get('event:5');
    if (!before) throw new Error('no box');
    const landing = t.land('event', { x: before.x - 4, y: 0 }, ['event:1']);
    expect(landing?.word).toBe('After Beta');
    const after = t.drop('event', { x: before.x - 4, y: 0 }, ['event:1']).doc;
    expect(after.nodes.map(n => n.label)).toEqual([
      'First sketch',
      'Funded',
      'Beta',
      'Idea',
      'Launch',
    ]);
    expect(after.edges.map(e => [e.from, e.to])).toEqual([
      ['event:2', 'event:3'],
      ['event:3', 'event:4'],
      ['event:4', 'event:1'],
      ['event:1', 'event:5'],
    ]);
  });

  it('adds an event after the selected one with Enter', () => {
    const t = test();
    const after = t.select(['event:2']).key('Enter').doc;
    expect(after.nodes.map(n => n.label)[2]).toBe('Event');
    expect(after.edges).toHaveLength(5);
  });

  it('keeps the chain whole when an event is deleted', () => {
    const t = test();
    const after = t.select(['event:3']).run('deleteElements').doc;
    expect(after.edges.map(e => [e.from, e.to])).toEqual([
      ['event:1', 'event:2'],
      ['event:2', 'event:4'],
      ['event:4', 'event:5'],
    ]);
  });
});

describe('the conversation', () => {
  const test = () => testKind(chat, { doc: docOf(SAMPLE_CHAT, chat) });

  it('passes the standard checks', () => {
    expect(
      test()
        .checks()
        .every(c => c.ok)
    ).toBe(true);
  });

  it('draws each person as a column as long as the talk', () => {
    const { boxes, lines } = test().drawn();
    const guest = boxes.get('p:Guest');
    const last = lines.get('m:5');
    if (!guest || !last) throw new Error('not drawn');
    expect(guest.h).toBeGreaterThan((last.at(-1)?.y ?? 0) - guest.y);
    expect(lines.get('m:1')?.[0]?.y).toBeLessThan(
      lines.get('m:2')?.[0]?.y ?? 0
    );
  });

  it('moves a message to another turn by a drag', () => {
    const t = test();
    const first = t.drawn().lines.get('m:1')?.[0];
    if (!first) throw new Error('not drawn');
    const after = t.drop('message', { x: first.x, y: 1000 }, ['m:1']).doc;
    expect(after.edges.map(e => e.id)).toEqual([
      'm:2',
      'm:3',
      'm:4',
      'm:5',
      'm:1',
    ]);
  });

  it('moves a message earlier with Alt and the up arrow', () => {
    const after = test().select(['m:3']).key('Alt+ArrowUp').doc;
    expect(after.edges.map(e => e.id).slice(0, 3)).toEqual([
      'm:1',
      'm:3',
      'm:2',
    ]);
  });

  it('adds a message where a line drawn from a person is let go', () => {
    const t = test();
    const host = t.drawn().boxes.get('p:Kitchen');
    if (!host) throw new Error('not drawn');
    const landing = t.connect('p:Guest', {
      x: host.x + host.w / 2,
      y: host.y + host.h - 4,
    });
    expect(landing?.word).toBe('Sends to Kitchen');
    expect(landing?.run).toMatchObject({
      command: 'sendMessage',
      args: { from: 'p:Guest', to: 'p:Kitchen', index: 5 },
    });
  });

  it("sends a message when a person's line is dragged to another column", () => {
    const t = test();
    const host = t.drawn().boxes.get('p:Kitchen');
    if (!host) throw new Error('not drawn');
    const at = { x: host.x + host.w / 2, y: host.y + host.h - 4 };
    const landing = t.land('send', at, ['p:Guest']);
    expect(landing?.word).toBe('Sends to Kitchen');
    expect(landing?.run).toEqual(t.connect('p:Guest', at)?.run);
    const after = t.drop('send', at, ['p:Guest']).doc;
    expect(after.edges.at(-1)).toMatchObject({
      from: 'p:Guest',
      to: 'p:Kitchen',
    });
  });

  it('shows arrows by a selected message that move it earlier or later', () => {
    const t = test().select(['m:3']);
    const shown = t.handles('m:3');
    expect(shown.map(h => [h.name, h.glyph])).toEqual([
      ['replyTo', undefined],
      ['earlier', 'up'],
      ['later', 'down'],
    ]);
    const earlier = shown.find(h => h.name === 'earlier')?.run;
    if (!earlier || typeof earlier === 'string') throw new Error('no arrow');
    const after = t.run(earlier.command, earlier.args).doc;
    expect(after.edges.map(e => e.id).slice(0, 3)).toEqual([
      'm:1',
      'm:3',
      'm:2',
    ]);
    // The first message has no turn before it, the last none after.
    expect(
      test()
        .select(['m:1'])
        .handles('m:1')
        .map(h => h.name)
    ).toEqual(['replyTo', 'later']);
    expect(
      test()
        .select(['m:5'])
        .handles('m:5')
        .map(h => h.name)
    ).toEqual(['replyTo', 'earlier']);
  });

  it('reads back its own text', () => {
    expect(test().roundTrip()?.text).toBe(SAMPLE_CHAT);
  });

  it('draws each person with the shape the kind brings', async () => {
    const drawn = await renderDiagram(docOf(SAMPLE_CHAT, chat), {
      kinds: [chat],
    });
    expect(drawn.status).toBe('ok');
    if (drawn.status !== 'ok') return;
    expect(drawn.svg).toContain('data-drawsmith-shape="custom:participant"');
    expect(drawn.warnings.map(w => w.code)).not.toContain('shape-not-drawn');
  });
});

describe('the call flow', () => {
  // The sequence layout is not one a test can run at once, so the boxes
  // and lines are those the library draws, laid out once.
  let drawn: Pick<TestKindOptions, 'boxes' | 'lines'> = {};
  beforeAll(async () => {
    const out = await prepareRender(CALL, { kinds: [callFlow] });
    if (out.status !== 'ok') throw new Error(out.status);
    drawn = {
      boxes: Object.fromEntries(out.geometry.nodes.map(n => [n.id, n])),
      lines: Object.fromEntries(out.geometry.edges.map(e => [e.id, e.points])),
    };
  });
  const test = () => testKind(callFlow, { doc: CALL, ...drawn });

  it('passes the standard checks', () => {
    expect(
      test()
        .checks()
        .every(c => c.ok)
    ).toBe(true);
  });

  it('is laid out and drawn as a sequence diagram, alone and as a region', async () => {
    for (const doc of [CALL, CANVAS]) {
      const drawn = await renderDiagram(doc, { kinds: [callFlow] });
      expect(drawn.status).toBe('ok');
      if (drawn.status !== 'ok') return;
      const stems = drawn.svg.match(/data-drawsmith-part="stem"/g) ?? [];
      expect(stems).toHaveLength(doc.nodes.length);
    }
  });

  it('moves a lifeline to another place by a drag', () => {
    const t = test();
    const callee = t.drawn().boxes.get('callee');
    if (!callee) throw new Error('not drawn');
    const after = t.drop('lifeline', { x: callee.x + callee.w + 40, y: 0 }, [
      'caller',
    ]).doc;
    expect(after.nodes.map(n => n.id)).toEqual(['switch', 'callee', 'caller']);
  });

  it('answers the selected message with Mod+E', () => {
    const after = test().select(['ring']).key('Mod+E').doc;
    expect(after.edges.map(e => [e.from, e.to, e.messageType])).toEqual([
      ['caller', 'switch', undefined],
      ['switch', 'callee', undefined],
      ['callee', 'switch', 'return'],
      ['callee', 'caller', undefined],
    ]);
  });

  it('has no handle at the end of a tail, and keeps the rest', () => {
    const t = test().select(['switch']);
    const names = t.handles('switch').map(h => h.name);
    expect(names).not.toContain('tail');
    expect(names).toContain('addActivation');
    const ends = test()
      .select(['dial'])
      .handles('dial')
      .map(h => h.name);
    expect(ends).toEqual(expect.arrayContaining(['to', 'from']));
  });

  it('says its own word for the menu row that tidies it', () => {
    expect(callFlow.words?.tidyAll).toBe('Tidy up the call flow');
    expect(callFlow.menu?.map(r => r.label)).toContain('tidyAll');
  });
});
