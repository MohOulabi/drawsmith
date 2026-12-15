import { describe, expect, it } from 'vitest';
import { actionsFor, tipsAt } from './actions';
import { graph, lanes } from './graph';
import { ancestors, initial, parseLog, plan, SAMPLE } from './history';
import { logTree } from './history-tree';
import { SCENARIOS } from './scenarios';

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
    expect(p.result.commits).toHaveLength(9);
    expect(p.command).toBe('git switch feat/search && git rebase main');
  });
  it('retains both parents with --no-ff and detects repeated merges', () => {
    const r = initial(SAMPLE, 'merge');
    const p = plan(SAMPLE, r);
    expect(p.created[0].parents).toEqual(['906fb27', 'ad761b8']);
    expect(ancestors(p.result, p.created[0].id).size).toBe(8);
    expect(plan(p.result, r).issue).toContain('already includes');
    expect(plan(p.result, r).upToDate).toBe(true);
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
    expect(p.result.commits).toHaveLength(10);
    expect(plan(SAMPLE, { ...r, pick: '4fa803c' }).issue).toBeTruthy();
  });
  it('combines a topic in one commit without joining histories', () => {
    const p = plan(SAMPLE, initial(SAMPLE, 'squash'));
    expect(p.command).toBe(
      'git switch main && git merge --squash feat/search && git commit'
    );
    expect(p.created).toHaveLength(1);
    expect(p.created[0].parents).toEqual(['906fb27']);
    expect(p.result.branches.get('feat/search')).toBe('ad761b8');
  });
  it('reverts only a commit on the chosen branch', () => {
    const r = initial(SAMPLE, 'revert');
    const p = plan(SAMPLE, r);
    expect(p.created[0].parents).toEqual(['906fb27']);
    expect(p.command).toBe('git switch main && git revert 906fb27');
    expect(plan(SAMPLE, { ...r, pick: 'ad761b8' }).issue).toContain('on main');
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
      expect(doc.edges.length).toBe(8);
      expect(new Set(doc.nodes.map(n => [n.x, n.y].join(','))).size).toBe(9);
      expect(doc.nodes.filter(n => !n.meta?.muted)).toHaveLength(4);
    }
  });
});

describe('Actions from a commit', () => {
  it('interprets the direction of a branch drop for each operation', () => {
    const source = SAMPLE.commits.find(c => c.id === 'ad761b8');
    if (!source) throw new Error('Missing fixture commit');
    const actions = actionsFor(SAMPLE, source, 'main');
    expect(actions.map(r => plan(SAMPLE, r).command)).toEqual([
      'git switch main && git merge --no-ff feat/search',
      'git switch main && git merge --squash feat/search && git commit',
      'git switch feat/search && git rebase main',
      'git switch main && git cherry-pick ad761b8',
    ]);
    expect(SAMPLE.branches.get('main')).toBe('906fb27');
  });
  it('limits ordinary commits to valid single-commit actions', () => {
    const middle = SAMPLE.commits.find(c => c.id === '5b9e270');
    if (!middle) throw new Error('Missing fixture commit');
    expect(actionsFor(SAMPLE, middle, 'main').map(r => r.operation)).toEqual([
      'cherry-pick',
    ]);
    expect(
      actionsFor(SAMPLE, middle, 'feat/search').map(r => r.operation)
    ).toEqual(['revert']);
    expect(actionsFor(SAMPLE, middle, 'missing')).toHaveLength(0);
  });
  it('does not offer a mainline-dependent pick or revert on a merge', () => {
    const merged = plan(SAMPLE, initial(SAMPLE, 'merge'));
    expect(
      actionsFor(merged.result, merged.created[0], 'fix/cart').map(
        r => r.operation
      )
    ).toEqual(['merge', 'squash']);
  });
  it('supports shared tips and preserves the chosen source', () => {
    const history = parseLog(
      'cc34\tab12\tmain\tShared\nff45\tab12\ttopic, backup\tOthers\nab12\t\t\tRoot'
    );
    const c = history.commits.find(commit => commit.id === 'ff45');
    if (!c) throw new Error('Missing fixture commit');
    expect(tipsAt(history, c.id)).toEqual(['topic', 'backup']);
    expect(actionsFor(history, c, 'main', 'backup')[0].target).toBe('backup');
  });
  it('only shows file counts from the fixture and traces projected IDs back to the source', () => {
    const replay = plan(SAMPLE, initial(SAMPLE, 'rebase'));
    for (const [i, c] of replay.created.entries()) {
      expect(c.stats).toBeUndefined();
      expect(c.original).toBe(replay.affected[i].id);
    }
    const input = parseLog('ab12\tcd34\tmain\tMessage\ncd34\t\ttopic\tRoot');
    expect(input.commits[0].stats).toBeUndefined();
  });
});

describe('Commit details and history rails', () => {
  it('renders every parent link and never connects across hidden commits', () => {
    const history = SCENARIOS.release.history;
    const commits = [...history.commits].reverse();
    const tracks = lanes(history);
    const { edges } = logTree(commits, tracks);
    expect(edges).toHaveLength(
      commits.reduce((sum, c) => sum + c.parents.length, 0)
    );
    expect(
      edges.filter(edge => edge.id === '4f12586').map(edge => edge.parent)
    ).toEqual(['42dde0a', 'a45be13']);
    const filtered = logTree(
      commits.filter(c => c.id !== 'a45be13'),
      tracks
    );
    expect(filtered.edges.filter(edge => edge.id === '4f12586')).toHaveLength(
      1
    );
  });
  it('keeps the expanded card separate from its neighbors and includes accurate details', () => {
    const open = graph(SAMPLE, 'ad761b8', false, true, false, 'files');
    const node = open.nodes.find(n => n.id === 'ad761b8');
    if (!node) throw new Error('No expanded node');
    expect(node.label).toContain('Search.tsx');
    expect(node.label).toContain('+48');
    for (const other of open.nodes) {
      if (node === other) continue;
      const overlap = (field: 'x' | 'y', size: 'w' | 'h') =>
        Math.min(
          (node[field] ?? 0) + (node[size] ?? 0),
          (other[field] ?? 0) + (other[size] ?? 0)
        ) - Math.max(node[field] ?? 0, other[field] ?? 0);
      expect(overlap('x', 'w') > 0 && overlap('y', 'h') > 0).toBe(false);
    }
    const people = graph(SAMPLE, 'ad761b8', false, true, false, 'people');
    expect(people.nodes.find(n => n.id === 'ad761b8')?.label).toContain(
      'Co-author'
    );
  });
  it('opens every guided operation on a valid history and retains co-authors on replay', () => {
    for (const { history, operation } of Object.values(SCENARIOS)) {
      expect(plan(history, initial(history, operation)).issue).toBeUndefined();
    }
    const first = plan(SAMPLE, initial(SAMPLE, 'rebase'));
    expect(first.created.at(-1)?.coauthor).toBe('Eli Brooks');
  });
});
