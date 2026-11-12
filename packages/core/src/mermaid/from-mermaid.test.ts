import { describe, expect, it } from 'vitest';

import { fromMermaid } from './from-mermaid';
import { mermaidFiles } from './test-helpers';

/* `partial` tells text that is not a diagram yet from text that never
   will be, without knowing whether the caller passed `streaming`. */

describe('partial', () => {
  it.each([
    ['prose before the fence', 'Here is the flow you asked for:\n\n'],
    ['a half-written fence', 'Here is the flow:\n\n```mer'],
    ['an open fence with nothing in it yet', 'Here:\n```mermaid\n'],
    ['open front matter', '---\ntitle: Flow\n'],
    ['a header still being written', '```mermaid\nflowch'],
  ])('is set on an empty result for %s', (_, text) => {
    const r = fromMermaid(text, { streaming: true });
    expect(r.status).toBe('empty');
    expect(r.partial).toBe(true);
  });

  it('is set on a header with nothing under it yet', () => {
    const r = fromMermaid('```mermaid\nerDiagram\n', { streaming: true });
    expect(r.status === 'ok' && r.doc.nodes).toEqual([]);
    expect(r.partial).toBe(true);
  });

  it('is set on a diagram still arriving, and on a type not read', () => {
    expect(
      fromMermaid('flowchart LR\n  a --> b\n', { streaming: true })
    ).toMatchObject({ status: 'ok', partial: true });
    expect(fromMermaid('pie\n', { streaming: true })).toMatchObject({
      status: 'unsupported',
      partial: true,
    });
  });

  it('is absent once a fence closes, whatever comes after', () => {
    const empty = fromMermaid('```mermaid\n```\nThat is all.\n', {
      streaming: true,
    });
    expect(empty.status).toBe('empty');
    expect(empty).not.toHaveProperty('partial');
    const done = fromMermaid('```mermaid\nflowchart LR\n  a --> b\n```\nMore', {
      streaming: true,
    });
    expect(done.status).toBe('ok');
    expect(done).not.toHaveProperty('partial');
  });

  it('is never set without streaming', () => {
    for (const [, text] of mermaidFiles('flowchart'))
      for (const k of [0, 10, text.length >> 1, text.length])
        expect(fromMermaid(text.slice(0, k))).not.toHaveProperty('partial');
    expect(fromMermaid('Here is the flow:\n')).not.toHaveProperty('partial');
  });
});
