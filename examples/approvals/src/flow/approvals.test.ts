import type { DiagramDoc } from '@drawsmith/core';
import { runRules } from '@drawsmith/core';
import type { Marks } from '@drawsmith/core/svg';
import type { MarkStore } from '@drawsmith/react';
import { describe, expect, it } from 'vitest';
import type { Runner } from '@/components/workflow/run-panel';
import { arabicNumber } from '@/lib/arabic-count';
import { approvalRunner } from './runner';
import { sampleFlow } from './sample';
import { approvalStepTypes, KIND } from './step-types';
import { type LogLine, WORDS } from './words';

const EN = approvalStepTypes(false, WORDS.en.labels);
const AR = approvalStepTypes(true, WORDS.ar.labels);

/** A line from one step's port to another's, as the editor asks. */
function ask(doc: DiagramDoc, from: string, fromPort: string, to: string) {
  return EN.canConnect({
    from: { id: from, port: fromPort },
    to: { id: to, port: 'in' },
    doc,
  } as Parameters<typeof EN.canConnect>[0]);
}

describe('the step types', () => {
  it('are kept under their own namespace: shapes, kind and rules', () => {
    expect(EN.pack.shapes.map(s => s.name)).toContain(
      'custom:approvals/approve'
    );
    expect(EN.kind.name).toBe(KIND);
    expect(EN.pack.rules.map(r => r.name)).toEqual([
      'custom:workflow/approvals/reachable',
      'custom:workflow/approvals/required-ports',
    ]);
    expect(EN.kind.label).toBe('Approval flow');
    expect(AR.kind.label).toBe('مسار موافقة');
    expect(Object.keys(EN.kind.nodes ?? {})).toHaveLength(8);
    expect(EN.kind.nodes?.approve?.label).toBe('Approval');
  });

  it('put the ins on the side the words start from', () => {
    const doc = sampleFlow('ar');
    const join = doc.nodes.find(n => n.id === 'join');
    if (!join) throw new Error('no join');
    const shape = AR.pack.shapes.find(s => s.name === join.shape);
    const ports = typeof shape?.ports === 'function' ? [] : shape?.ports;
    expect(ports?.map(p => [p.name, p.dir])).toEqual([
      ['decision', 'right'],
      ['check', 'right'],
      ['out', 'left'],
    ]);
  });

  it('give each step its type and its settings under the defaults', () => {
    const doc = sampleFlow('en', { amount: 300 });
    const request = doc.nodes[0];
    expect(EN.typeOf(request)).toBe('request');
    expect(request && EN.settingsOf(request)).toEqual({
      who: 'Huda',
      amount: 300,
      what: 'a laptop',
    });
    expect(EN.typeOf({ id: 'x', shape: 'custom:approve' })).toBeUndefined();
  });
});

describe('the connection rule', () => {
  const doc = sampleFlow('en', { unfinished: true });
  const withRecord: DiagramDoc = {
    ...doc,
    nodes: [
      ...doc.nodes,
      { id: 'record', ...EN.newStep('record', { label: 'Record' }) },
    ],
  };

  it('refuses a budget check into the record, saying why', () => {
    expect(ask(withRecord, 'check', 'result', 'record')).toEqual({
      allowed: false,
      reason: 'in on Record does not take what result gives.',
    });
    const ar = AR.canConnect({
      from: { id: 'check', port: 'result' },
      to: { id: 'record', port: 'in' },
      doc: withRecord,
    } as Parameters<typeof AR.canConnect>[0]);
    expect(ar).toEqual({
      allowed: false,
      reason: 'لا يقبل «مدخل» في Record ما يعطيه «النتيجة».',
    });
  });

  it('takes a decision or a request into the record', () => {
    expect(ask(withRecord, 'join', 'out', 'record')).toBe(true);
    expect(ask(withRecord, 'route', 'under', 'record')).toBe(true);
  });

  it('refuses a line into the request, and a second out of a full port', () => {
    expect(ask(doc, 'route', 'under', 'request')).toMatchObject({
      allowed: false,
      reason: 'Expense request starts the flow, so no line goes into it.',
    });
    expect(ask(doc, 'route', 'over', 'check')).toMatchObject({
      allowed: false,
      reason: 'over the limit on Over 1,000? takes no more lines.',
    });
  });
});

describe('the pack rules', () => {
  it('find what an unfinished flow lacks, under the kind', () => {
    const doc = sampleFlow('en', { unfinished: true });
    const found = runRules(doc, [], { kinds: [EN.kind] });
    expect(found.map(f => [f.rule, f.message])).toEqual([
      [
        'custom:workflow/approvals/required-ports',
        'Over 1,000? has no line at under the limit.',
      ],
    ]);
    const stray: DiagramDoc = {
      ...doc,
      nodes: [
        ...doc.nodes,
        { id: 'record', ...EN.newStep('record', { label: 'Record' }) },
      ],
    };
    expect(
      runRules(stray, [], { kinds: [EN.kind] }).map(f => f.message)
    ).toContain('Nothing reaches Record.');
    expect(runRules(sampleFlow('en'), [], { kinds: [EN.kind] })).toEqual([]);
  });
});

/** A timer the test lets go of by hand. */
function handTimers() {
  const timers: { ms: number; go: () => void }[] = [];
  return {
    wait: (ms: number) =>
      new Promise<void>(resolve => {
        timers.push({ ms, go: resolve });
      }),
    /** Lets every timer of `ms` go. */
    release(ms: number) {
      for (const t of timers.filter(t => t.ms === ms)) t.go();
    },
  };
}

const instant = () => Promise.resolve();

function marksSeen() {
  let now: Record<string, string> = {};
  return {
    target: {
      set: (m: Marks) => {
        now = { ...(m as Record<string, string>) };
      },
      update: (m: Marks) => {
        now = { ...now, ...(m as Record<string, string>) };
      },
    } as unknown as MarkStore,
    get: () => now,
  };
}

/** A runner of the flow in English or Arabic, on the timers given. */
function runnerOf(
  stepTypes = EN,
  wait: (ms: number) => Promise<void> = instant,
  lang: 'en' | 'ar' = 'en'
): Runner {
  return approvalRunner({ stepTypes, words: WORDS[lang], wait });
}

const keys = (r: Runner) =>
  r.get().log.map(l => (l.detail ? `${l.key} ${l.detail}` : l.key));

/** Waits until no run is going. */
async function settled(r: Runner) {
  for (let i = 0; i < 100 && r.get().running; i++)
    await new Promise(resolve => setTimeout(resolve, 0));
  await new Promise(resolve => setTimeout(resolve, 0));
}

describe('a whole run', () => {
  it('holds at the approval, reminds, and goes on with the answer', async () => {
    const session = runnerOf();
    const marks = marksSeen();
    session.start(sampleFlow('en'), marks.target);
    await settled(session);
    expect(session.get().running).toBe(false);
    expect(session.get().asking).toEqual([
      {
        step: 'approve',
        question: {
          text: 'Manager approves: does Omar approve?',
          answers: [
            { value: 'approved', label: 'Approve' },
            { value: 'rejected', label: 'Reject' },
          ],
        },
      },
    ]);
    expect(keys(session)).toEqual([
      'start',
      'requested',
      'routed over',
      'split',
      'asked Omar',
      'checked within',
      'reminded Omar',
      'ended held',
    ]);
    expect(marks.get()).toMatchObject({
      approve: 'held',
      join: 'held',
      check: 'done',
      reminder: 'done',
      'check-join': 'passed',
    });
    session.answer('approve', 'approved');
    await settled(session);
    expect(session.get()).toMatchObject({ running: false, asking: [] });
    expect(keys(session).slice(8)).toEqual([
      'answered approved',
      'joined',
      'recorded approved',
      'ended completed',
    ]);
    expect(marks.get()).toMatchObject({
      approve: 'done',
      join: 'done',
      record: 'done',
      'join-record': 'passed',
    });
  });

  it('records a rejection, and a request over the budget as rejected', async () => {
    const session = runnerOf();
    session.start(sampleFlow('en'), marksSeen().target);
    await settled(session);
    session.answer('approve', 'rejected');
    await settled(session);
    expect(keys(session).at(-2)).toBe('recorded rejected');

    session.start(sampleFlow('en', { amount: 6000 }), marksSeen().target);
    await settled(session);
    expect(keys(session)).toContain('checked over');
    session.answer('approve', 'approved');
    await settled(session);
    expect(keys(session).at(-2)).toBe('recorded rejected');
  });

  it('records a small request at once, with nobody asked', async () => {
    const session = runnerOf();
    session.start(sampleFlow('en', { amount: 300 }), marksSeen().target);
    await settled(session);
    expect(keys(session)).toEqual([
      'start',
      'requested',
      'routed under',
      'recorded approved',
      'ended completed',
    ]);
    expect(session.get().asking).toEqual([]);
  });

  it('takes an answer given while the reminder waits in the same run, and sends no reminder', async () => {
    const timers = handTimers();
    const session = runnerOf(EN, timers.wait);
    session.start(sampleFlow('en'), marksSeen().target);
    await new Promise(r => setTimeout(r, 0));
    expect(session.get().asking).toHaveLength(1);
    session.answer('approve', 'approved');
    expect(session.get()).toMatchObject({ running: true, asking: [] });
    // The approval goes on at once, before the timers end.
    await new Promise(r => setTimeout(r, 0));
    expect(keys(session)).toContain('answered approved');
    timers.release(600);
    timers.release(2000);
    await settled(session);
    expect(keys(session)).toContain('no-reminder');
    expect(keys(session)).not.toContain('ended held');
    expect(keys(session).filter(k => k === 'start')).toHaveLength(1);
    expect(keys(session).slice(-3)).toEqual([
      'joined',
      'recorded approved',
      'ended completed',
    ]);
  });

  it('refuses a flow the rules find something in, naming it', () => {
    const session = runnerOf();
    session.start(sampleFlow('en', { unfinished: true }), marksSeen().target);
    expect(session.get().running).toBe(false);
    expect(session.get().log).toMatchObject([
      { key: 'start' },
      { key: 'refused' },
      {
        key: 'finding',
        step: 'route',
        text: 'Over 1,000? has no line at under the limit.',
      },
    ]);
  });

  it('stops a held run and forgets the question', async () => {
    const session = runnerOf();
    session.start(sampleFlow('en'), marksSeen().target);
    await settled(session);
    session.stop();
    expect(session.get()).toMatchObject({ running: false, asking: [] });
    expect(keys(session).at(-1)).toBe('ended cancelled');
  });

  it('says every line in both languages', async () => {
    const session = runnerOf(AR, instant, 'ar');
    session.start(sampleFlow('ar'), marksSeen().target);
    await settled(session);
    session.answer('approve', 'approved');
    await settled(session);
    // The page's handlers say only the page's own keys.
    const log = session.get().log as readonly LogLine[];
    for (const lang of ['en', 'ar'] as const)
      for (const line of log)
        expect(WORDS[lang].line(line).length).toBeGreaterThan(3);
    expect(WORDS.ar.line(log[1] ?? { at: 0, key: 'start' })).toBe(
      `طلب مصروف: طلب من هدى بمبلغ ${arabicNumber(2400)} من أجل حاسوب محمول.`
    );
  });
});
