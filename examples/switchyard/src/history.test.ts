import { describe, expect, it } from 'vitest';
import { graph } from './graph';
import { ancestors, initial, parseLog, plan, SAMPLE } from './history';

describe('Git history', () => {
  it('replays just the topic commits and preserves their diagram identity', () => {
    const p = plan(SAMPLE, initial(SAMPLE, 'rebase'));
    expect(p.affected.map(c => c.subject)).toEqual([
      'Index products',
      'Rank results',
      'Add shortcuts',
    ]);
    expect(p.created.map(c => c.parents)).toEqual([
      ['906fb27'],
      ['new-1'],
      ['new-2'],
    ]);
    expect(p.created.map(c => c.key)).toEqual(p.affected.map(c => c.key));
    expect(SAMPLE.branches.get('feat/search')).toBe('ad761b8');
    expect(p.result.branches.get('feat/search')).toBe('new-3');
    expect(p.result.commits).toHaveLength(10);
    expect(p.command).toBe('git switch feat/search && git rebase main');
  });
  it('retains both parents with --no-ff and detects repeated merges', () => {
    const r = initial(SAMPLE, 'merge');
    const p = plan(SAMPLE, r);
    expect(p.created[0].parents).toEqual(['906fb27', 'ad761b8']);
    expect(ancestors(p.result, p.created[0].id).size).toBe(9);
    expect(plan(p.result, r).issue).toContain('already includes');
    expect(
      plan(p.result, { ...r, operation: 'rebase', target: 'fix/cart' }).issue
    ).toContain('merge');
  });
  it('preserves original commits that another branch still reaches', () => {
    const history = parseLog(
      'cc34\tab12\tmain\tShared\nff45\tab12\ttopic, backup\tOthers\nab12\t\t\tRoot'
    );
    const p = plan(history, initial(history, 'rebase'));
    expect(p.result.commits.map(c => c.id)).toContain('ff45');
    expect(p.created[0].key).not.toBe('ff45');
    expect(p.result.branches.get('backup')).toBe('ff45');
  });
  it('copies a single change and rejects an ancestor', () => {
    const r = initial(SAMPLE, 'cherry-pick');
    const p = plan(SAMPLE, { ...r, pick: '4ac7e20' });
    expect(p.command).toBe('git switch main && git cherry-pick 4ac7e20');
    expect(p.created[0].subject).toBe('Fix quantity');
    expect(p.result.commits).toHaveLength(11);
    expect(plan(SAMPLE, { ...r, pick: '4fa803c' }).issue).toBeTruthy();
  });
  it('fast-forwards a branch without inventing a commit', () => {
    const h = parseLog('bb22\taa11\tmain\tAhead\naa11\t\tfeature\tStart');
    const p = plan(h, initial(h, 'rebase'));
    expect(p.created).toHaveLength(0);
    expect(p.result.branches.get('feature')).toBe('bb22');
  });
  it('declines malformed or ambiguous input and shell syntax', () => {
    expect(() => parseLog('abcdef some subject')).toThrow();
    expect(() => parseLog('ab12\t\tmain, bad;echo\tOops')).toThrow();
    expect(() => parseLog('ab12\tcd34\tmain\tA\ncd34\tab12\tdev\tB')).toThrow();
    const h = parseLog('bb22\t0099\tmain\tA\naa11\t8877\tdev\tB');
    expect(plan(h, initial(h, 'rebase')).issue).toContain('common ancestor');
  });
  it('preserves authors and accepts tabs in a subject within the log limit', () => {
    const row = 'abcd\t1234\tmain\tAsha\tAlign\tlabels';
    const h = parseLog([row, '1234\t\tdev\tBo\tRoot'].join('\n'));
    expect(h.commits[1]).toMatchObject({
      author: 'Asha',
      subject: 'Align labels',
    });
    expect(() => parseLog(Array(81).fill(row).join('\n'))).toThrow(
      '80 commits'
    );
  });

  it('keeps the same Git topology in both orientations', () => {
    for (const vertical of [true, false]) {
      const doc = graph(SAMPLE, 'ad761b8', vertical);
      expect(doc.edges.length).toBe(9);
      expect(new Set(doc.nodes.map(n => [n.x, n.y].join(','))).size).toBe(10);
      expect(doc.nodes.filter(n => !n.meta?.muted)).toHaveLength(5);
    }
  });
});
