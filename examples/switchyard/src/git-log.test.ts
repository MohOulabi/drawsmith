import { describe, expect, it } from 'vitest';
import { actionsFor } from './actions';
import { initial, parseLog, plan, supportsOperation } from './history';

describe('Git log paste', () => {
  it('rejoins wrapped subjects and preserves separators, empty columns and CRLF', () => {
    const history = parseLog(
      '@05bda69::246dfce::main::Maya Chen::feat: add Drawsm\r\nith::canvas\r\n@246dfce::::::Maya Chen::Start\r\n'
    );
    expect(history.commits[0].parents).toEqual([]);
    expect(history.commits[1]).toMatchObject({
      parents: ['246dfce'],
      author: 'Maya Chen',
      subject: 'feat: add Drawsmith::canvas',
    });
    expect([...history.branches]).toEqual([['main', '05bda69']]);
  });
  it('keeps both parents and all names at a shared tip', () => {
    const history = parseLog(
      '@abc123::ab12 cd34::topic, main::Ada::Merge topic'
    );
    expect(history.commits[0].parents).toEqual(['ab12', 'cd34']);
    expect([...history.branches]).toEqual([
      ['main', 'abc123'],
      ['topic', 'abc123'],
    ]);
  });
  it('recovers terminal-expanded columns with wraps, empty refs and a root', () => {
    const history = parseLog(
      [
        '05bda69 246dfce main    Mohammed AlOulabi       feat(work): add Drawsm',
        'ith, with source links',
        '246dfce                 Mohammed AlOulabi       Initial commit',
      ].join('\n')
    );
    expect(history.commits.map(c => c.author)).toEqual([
      'Mohammed AlOulabi',
      'Mohammed AlOulabi',
    ]);
    expect(history.commits[1].subject).toBe(
      'feat(work): add Drawsmith, with source links'
    );
    expect(history.branches.get('main')).toBe('05bda69');
  });
  it('recovers four-column tab stops', () => {
    const history = parseLog(
      'abcd    ef12    dev Ada Park    Ship version one\nef12            Ada Park    Start'
    );
    expect(history.commits[1]).toMatchObject({
      author: 'Ada Park',
      subject: 'Ship version one',
    });
  });
  it('counts commits rather than physical lines for the import limit', () => {
    const rows = Array.from(
      { length: 81 },
      (_, i) =>
        `@${String(i).padStart(4, '0')}::::${i === 0 ? 'main' : ''}::Ada::Wrapped\n subject`
    );
    expect(parseLog(rows.slice(0, 80).join('\n')).commits).toHaveLength(80);
    expect(() => parseLog(rows.join('\n'))).toThrow(/80 commits/);
  });
  it('rejects malformed records and reports the physical line after wrapping', () => {
    expect(() => parseLog('@aaaa::::::A::No refs')).toThrow(/branch tips/);
    expect(() => parseLog('@aaaa::::bad;echo::A::Start')).toThrow(/branch/);
    expect(() =>
      parseLog('@aaaa::::main::A::Wrap\nped\n@aaaa::::::A::Again')
    ).toThrow(/Duplicate commit on line 3/);
    expect(() => parseLog('@aaaa::abcd xyz::main::A::Start')).toThrow(
      /parent ID/
    );
    expect(() =>
      parseLog('abcd    ef12    dev Ada Lee Ship version one')
    ).toThrow(/updated command/);
    expect(() => parseLog('aaaa bbbb main first last subject')).toThrow(
      /updated command/
    );
  });
});

describe('single local branch', () => {
  it('offers revert on a non-merge ancestor and blocks two-branch operations', () => {
    const history = parseLog(
      '@aaaa::bbbb cccc::main::A::Merge\n@bbbb::dddd::::A::Fix'
    );
    const request = initial(history, 'revert');
    expect(request.pick).toBe('bbbb');
    expect(plan(history, request).command).toBe(
      'git switch main && git revert bbbb'
    );
    expect(
      actionsFor(history, history.commits[0], 'main').map(r => r.operation)
    ).toEqual(['revert']);
    for (const op of ['rebase', 'merge', 'squash', 'cherry-pick'] as const) {
      expect(supportsOperation(history, op)).toBe(false);
      expect(plan(history, initial(history, op)).issue).toBeTruthy();
    }
  });
  it('allows a cherry-pick when a separate commit is available', () => {
    const history = parseLog('@aaaa::::main::A::First\n@bbbb::::::A::Other');
    expect(supportsOperation(history, 'cherry-pick')).toBe(true);
    expect(plan(history, initial(history, 'cherry-pick')).command).toBe(
      'git switch main && git cherry-pick bbbb'
    );
  });
});
