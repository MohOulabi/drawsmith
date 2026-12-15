export interface Commit {
  id: string;
  parents: string[];
  subject: string;
  author: string;
  /** Preserve visual identity when an unshared commit moves. */
  key: string;
}

export interface History {
  commits: Commit[];
  branches: Map<string, string>;
}

export const LOG_COMMAND =
  "git log --branches --topo-order --max-count=80 --decorate=short '--decorate-refs=refs/heads/*' --format='%h%x09%p%x09%D%x09%an%x09%s'";

const HASH = /^[0-9a-f]{4,64}$/;
const REF = /^[A-Za-z0-9_][A-Za-z0-9_./-]*$/;

/** Parse a bounded, child-first log. Treat missing parents as boundaries,
 * never as proof that two branches have no common ancestor. */
export function parseLog(text: string): History {
  if (!text.trim())
    throw new Error('Paste the output of the Git command first.');
  if (text.length > 100_000)
    throw new Error('Use a shorter log, up to 100,000 characters.');
  const rows = text.replace(/[\r\n]+$/, '').split(/\r?\n/);
  if (rows.length > 80) throw new Error('Use up to 80 commits.');
  const commits: Commit[] = [];
  const branches = new Map<string, string>();
  const seen = new Set<string>();
  for (const [index, row] of rows.entries()) {
    const [id, ancestors, refs, ...title] = row.split('\t');
    const parents = ancestors?.split(' ').filter(Boolean) ?? [];
    if (
      !HASH.test(id) ||
      seen.has(id) ||
      refs === undefined ||
      parents.some(p => !HASH.test(p) || p === id || seen.has(p))
    ) {
      throw new Error(
        `Check line ${index + 1}. Use the command above and keep the tabs and commit order.`
      );
    }
    seen.add(id);
    for (const ref of refs.split(', ').filter(Boolean)) {
      if (
        !REF.test(ref) ||
        ref.includes('..') ||
        ref.endsWith('/') ||
        ref.endsWith('.') ||
        ref.includes('//') ||
        ref === 'HEAD' ||
        branches.has(ref)
      ) {
        throw new Error(
          'Use unique local branch names with letters, digits, dots, underscores, slashes or hyphens.'
        );
      }
      branches.set(ref, id);
    }
    const author = title.length > 1 ? title.shift()?.trim() : undefined;
    commits.push({
      author: author || 'Unknown',
      id,
      key: id,
      parents,
      subject: title.join(' ').trim() || 'Untitled commit',
    });
  }
  if (branches.size < 2)
    throw new Error(
      'Include at least two local branch tips in the log. Try a smaller repository.'
    );
  const first = [...branches.keys()].find(b => b === 'main' || b === 'master');
  const ordered = new Map(branches);
  if (first) {
    ordered.clear();
    ordered.set(first, branches.get(first) ?? '');
    for (const entry of branches) ordered.set(...entry);
  }
  return { commits: commits.reverse(), branches: ordered };
}

export const SAMPLE = parseLog(
  [
    'ad761b8\t5b9e270\tfeat/search\tMaya Chen\tAdd shortcuts',
    '5b9e270\t2da93c4\t\tEli Brooks\tRank results',
    '2da93c4\t4fa803c\t\tMaya Chen\tIndex products',
    'c56e931\t4ac7e20\tfix/cart\tNora Park\tRound totals',
    '4ac7e20\t82a401e\t\tNora Park\tFix quantity',
    '906fb27\t73ae49d\tmain\tAlex Diaz\tShip v1.2',
    '73ae49d\t82a401e\t\tEli Brooks\tUpdate prices',
    '82a401e\t4fa803c\t\tNora Park\tAdd cart',
    '4fa803c\te89304b\t\tAlex Diaz\tLoad catalog',
    'e89304b\t\t\tMaya Chen\tInit store',
  ].join('\n')
);

export function ancestors(history: History, tip: string): Set<string> {
  const found = new Set([tip]);
  for (const c of [...history.commits].reverse()) {
    if (found.has(c.id)) for (const id of c.parents) found.add(id);
  }
  return found;
}

export type Operation = 'rebase' | 'merge' | 'cherry-pick';
export interface Request {
  operation: Operation;
  branch: string;
  target: string;
  pick: string;
}
export interface Plan {
  result: History;
  created: Commit[];
  affected: Commit[];
  command: string;
  summary: string;
  issue?: string;
}

export function initial(history: History, operation: Operation): Request {
  const [main, topic] = history.branches.keys();
  const [branch, target] =
    operation === 'rebase' ? [topic, main] : [main, topic];
  return { operation, branch, target, pick: history.branches.get(topic) ?? '' };
}

function commitCount(n: number): string {
  return n === 1 ? '1 commit' : `${n} commits`;
}

/** A projection of parent links, never a claim about patches or conflicts.
 * New objects get intentionally non-hex IDs so they cannot pass for Git hashes. */
export function plan(history: History, request: Request): Plan {
  const { branch, target, operation, pick } = request;
  const head = history.branches.get(branch);
  const other = history.branches.get(target);
  function blocked(issue: string): Plan {
    return {
      result: history,
      created: [],
      affected: [],
      command: '',
      summary: '',
      issue,
    };
  }
  if (!head || !other || branch === target)
    return blocked('Choose two different branches.');
  const ours = ancestors(history, head);
  const theirs = ancestors(history, other);
  const known = new Set(history.commits.map(c => c.id));
  const branches = new Map(history.branches);
  const created: Commit[] = [];
  const reserved = new Set([...known, ...history.commits.map(c => c.key)]);
  let serial = 1;
  function add(
    subject: string,
    parents: string[],
    key?: string,
    author = 'You'
  ): Commit {
    while (reserved.has(`new-${serial}`)) serial++;
    const id = `new-${serial++}`;
    created.push({ id, key: key ?? id, subject, parents, author });
    branches.set(branch, id);
    return created[created.length - 1];
  }
  let affected: Commit[];
  let summary: string;
  let command = '';
  if (operation === 'cherry-pick') {
    const source = history.commits.find(c => c.id === pick);
    if (!source) return blocked('Select a commit on the graph.');
    if (source.parents.length > 1)
      return blocked(
        'Pick a non-merge commit. A merge needs a mainline parent.'
      );
    if (ours.has(pick))
      return blocked(
        `That commit is already on ${branch}. Pick one from another branch.`
      );
    affected = [source];
    add(source.subject, [head], undefined, source.author);
    summary = `Copy this change onto ${branch}. The original stays in place.`;
    if (HASH.test(source.id)) command = `git cherry-pick ${pick}`;
  } else {
    if (![...ours].some(id => theirs.has(id) && known.has(id)))
      return blocked(
        'No common ancestor in this log. Include the fork point to compare these branches.'
      );
    const unique = (a: Set<string>, b: Set<string>) =>
      history.commits.filter(c => a.has(c.id) && !b.has(c.id));
    if (ours.has(other))
      return blocked(
        `${branch} already includes ${target}. Try swapping the branches.`
      );
    if (operation === 'merge') {
      affected = unique(theirs, ours);
      add(`Merge ${target}`, [head, other]);
      summary = `Bring ${commitCount(affected.length)} into ${branch} with a two-parent merge commit.`;
      command = `git merge --no-ff ${target}`;
    } else {
      if (
        [...ours, ...theirs].some(
          id => !known.has(id) && !(ours.has(id) && theirs.has(id))
        )
      ) {
        return blocked(
          'The log cuts off a branch. Include its earlier commits to rebase.'
        );
      }
      affected = unique(ours, theirs);
      if (affected.some(c => c.parents.length > 1))
        return blocked(
          'This range includes a merge. Choose a linear branch to rebase.'
        );
      const shared = new Set<string>();
      for (const [ref, id] of branches)
        if (ref !== branch) {
          for (const parent of ancestors(history, id)) shared.add(parent);
        }
      let base = other;
      for (const commit of affected) {
        base = add(
          commit.subject,
          [base],
          shared.has(commit.id) ? undefined : commit.key,
          commit.author
        ).id;
      }
      branches.set(branch, base);
      summary = affected.length
        ? `Replay ${commitCount(affected.length)} on ${target}. Each gets a new ID.`
        : `Fast-forward ${branch} to ${target}. No commits need rewriting.`;
      command = `git rebase ${target}`;
    }
  }
  const all = { commits: [...history.commits, ...created], branches };
  const reachable = new Set<string>();
  for (const tip of branches.values())
    for (const id of ancestors(all, tip)) reachable.add(id);
  const result = {
    commits: all.commits.filter(c => reachable.has(c.id)),
    branches,
  };
  return {
    result,
    created,
    affected,
    summary,
    command: command ? `git switch ${branch} && ${command}` : '',
  };
}
