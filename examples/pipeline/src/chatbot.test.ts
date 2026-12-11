// A chatbot's dialogue drawn as steps: a greeting, messages, a question
// with one way out for each reply it offers and one for anything else, and
// a hand-off to a person. A question waits for the person's answer: the
// run holds there, and the next turn resumes it from that step with the
// reply. One set of types is made for each language, once.

import type { DiagramDoc, DiagramNode } from '@drawsmith/core';
import {
  defineSteps,
  hasStart,
  runStepRules,
  type StepSettings,
} from '@drawsmith/workflow';
import {
  type RunEvent,
  type RunOptions,
  runWorkflow,
  type StepHandlers,
} from '@drawsmith/workflow/run';
import { describe, expect, it } from 'vitest';

type Lang = 'en' | 'ar';
type Texts = { en: string; ar: string };
type Reply = { id: string; text: Texts };

const DIALOGUE_STEP_TYPES = {
  greeting: {
    outs: [{ name: 'next', maxEdges: 1 }],
    settings: { texts: { en: 'Hello', ar: 'مرحبًا' } },
  },
  message: {
    ins: [{ name: 'in' }],
    outs: [{ name: 'next', maxEdges: 1 }],
    settings: { texts: { en: '', ar: '' } },
  },
  question: {
    ins: [{ name: 'in' }],
    // One way out for each reply, each needing its line, and a fallback.
    outs: (_node: DiagramNode, s: Readonly<Record<string, unknown>>) => [
      ...((s.replies as Reply[] | undefined) ?? []).map(r => ({
        name: r.id,
        maxEdges: 1,
        required: true,
      })),
      { name: 'fallback' },
    ],
    settings: { texts: { en: '', ar: '' }, replies: [] },
  },
  handoff: { ins: [{ name: 'in' }], settings: { queue: 'support' } },
} as const;

/** The types in a language, made once for it. */
function dialogueStepTypes(lang: Lang) {
  return defineSteps(DIALOGUE_STEP_TYPES, {
    labels: {
      stepTypes:
        lang === 'en'
          ? { question: 'Question', handoff: 'Hand-off' }
          : { question: 'سؤال', handoff: 'تحويل' },
    },
  });
}
const STEP_TYPES = { en: dialogueStepTypes('en'), ar: dialogueStepTypes('ar') };
type DialogueMap = typeof DIALOGUE_STEP_TYPES;

/** What the bot said, as a server would send it. */
interface Said {
  to: string;
  text: string;
}

/** The handlers for one language, saying everything into `said`. */
function handlers(lang: Lang, said: Said[]): StepHandlers<DialogueMap> {
  const text = (s: Readonly<Record<string, unknown>>) =>
    (s.texts as Texts)[lang];
  return {
    greeting: ({ settings, runId }) => {
      said.push({ to: runId, text: text(settings) });
      return { next: null };
    },
    message: ({ settings, runId }) => {
      said.push({ to: runId, text: text(settings) });
      return { next: null };
    },
    // Asked: say the question and hold. Answered with the person's reply:
    // leave by that reply's way, or by the fallback.
    question: ({ settings, runId, answered, answer, step }) => {
      if (!answered) {
        said.push({ to: runId, text: text(settings) });
        return;
      }
      const reply = String(answer);
      const known = STEP_TYPES[lang]
        .portsOf(step)
        .outs.some(p => p.name === reply);
      return { [known ? reply : 'fallback']: undefined };
    },
    handoff: ({ settings, runId }) => {
      said.push({ to: runId, text: `queue:${String(settings.queue)}` });
    },
  };
}

function node(
  id: string,
  stepType: string,
  settings: StepSettings
): DiagramNode {
  return {
    id,
    shape: `custom:${stepType}`,
    label: id,
    meta: { settings },
  };
}

/** Hello, then: did that help? Yes says goodbye, no hands off, and
 *  anything else asks again in other words. */
const DIALOGUE: DiagramDoc = {
  version: 1,
  kind: 'flowchart',
  nodes: [
    node('hello', 'greeting', { texts: { en: 'Hello', ar: 'مرحبًا' } }),
    node('ask', 'question', {
      texts: { en: 'Did that help?', ar: 'هل ساعدك ذلك؟' },
      replies: [
        { id: 'yes', text: { en: 'Yes', ar: 'نعم' } },
        { id: 'no', text: { en: 'No', ar: 'لا' } },
      ],
    }),
    node('bye', 'message', { texts: { en: 'Goodbye', ar: 'مع السلامة' } }),
    node('again', 'message', {
      texts: { en: 'Please answer yes or no.', ar: 'أجب بنعم أو لا.' },
    }),
    node('person', 'handoff', { queue: 'billing' }),
  ],
  edges: [
    { id: 'e1', from: 'hello', fromPort: 'next', to: 'ask', toPort: 'in' },
    { id: 'e2', from: 'ask', fromPort: 'yes', to: 'bye', toPort: 'in' },
    { id: 'e3', from: 'ask', fromPort: 'no', to: 'person', toPort: 'in' },
    { id: 'e4', from: 'ask', fromPort: 'fallback', to: 'again', toPort: 'in' },
    { id: 'e5', from: 'again', fromPort: 'next', to: 'ask', toPort: 'in' },
  ],
};

async function turn(lang: Lang, options: RunOptions) {
  const said: Said[] = [];
  const events: RunEvent[] = [];
  const ended = await runWorkflow(
    STEP_TYPES[lang],
    DIALOGUE,
    handlers(lang, said),
    {
      ...options,
      onEvent: e => events.push(e),
    }
  ).ended;
  return { said, events, ended };
}

describe('a chatbot dialogue', () => {
  it('gives a question one way out per reply, from its own settings', () => {
    const ask = DIALOGUE.nodes[1] as DiagramNode;
    expect(
      STEP_TYPES.en.portsOf(ask).outs.map(p => [p.name, p.required])
    ).toEqual([
      ['yes', true],
      ['no', true],
      ['fallback', undefined],
    ]);
    expect(STEP_TYPES.en.typeOf(ask)).toBe('question');
    // Every reply has its line, so the rules find nothing.
    const rules = [...STEP_TYPES.en.pack.rules, hasStart(STEP_TYPES.en)];
    expect(runStepRules(DIALOGUE, rules)).toEqual([]);
    // A reply with no line is a finding, named by the reply, and the step
    // it led to is then reached by nothing.
    const missing = {
      ...DIALOGUE,
      edges: DIALOGUE.edges.filter(e => e.id !== 'e3'),
    };
    expect(runStepRules(missing, rules)).toMatchObject([
      { code: 'unreachable', step: 'person' },
      { code: 'port-unconnected', step: 'ask', port: 'no' },
    ]);
  });

  it('holds at a question, waiting for the person', async () => {
    const first = await turn('en', { runId: 'chat-1' });
    expect(first.said).toEqual([
      { to: 'chat-1', text: 'Hello' },
      { to: 'chat-1', text: 'Did that help?' },
    ]);
    expect(first.ended).toMatchObject({
      outcome: 'completed',
      held: ['ask'],
      started: 2,
    });
    expect(first.events.every(e => e.runId === 'chat-1')).toBe(true);
  });

  it('resumes from the question with the reply, one turn at a time', async () => {
    const yes = await turn('en', {
      runId: 'chat-1',
      from: [{ step: 'ask', value: 'yes', answer: true }],
    });
    expect(yes.said).toEqual([{ to: 'chat-1', text: 'Goodbye' }]);
    expect(yes.ended).toMatchObject({ outcome: 'completed', held: [] });

    const no = await turn('ar', {
      runId: 'chat-2',
      from: [{ step: 'ask', value: 'no', answer: true }],
    });
    expect(no.said).toEqual([{ to: 'chat-2', text: 'queue:billing' }]);

    // Anything else asks again, and holds at the question again.
    const other = await turn('ar', {
      runId: 'chat-3',
      from: [{ step: 'ask', value: 'maybe', answer: true }],
    });
    expect(other.said).toEqual([
      { to: 'chat-3', text: 'أجب بنعم أو لا.' },
      { to: 'chat-3', text: 'هل ساعدك ذلك؟' },
    ]);
    expect(other.ended).toMatchObject({ held: ['ask'], started: 3 });
  });

  it('counts the call limit by the turn', async () => {
    const limited = await turn('en', {
      from: [{ step: 'ask', value: 'maybe', answer: true }],
      maxStepRuns: 2,
    });
    expect(limited.ended).toMatchObject({ outcome: 'limit', limit: 2 });
  });

  it('keeps the words of each language in its own step types', () => {
    expect(STEP_TYPES.en.labelOf('question')).toBe('Question');
    expect(STEP_TYPES.ar.labelOf('question')).toBe('سؤال');
  });
});
