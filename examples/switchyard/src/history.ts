import { logRows } from './git-log';

export { LOG_COMMAND } from './git-log';

export interface Commit {
  id: string;
  parents: string[];
  subject: string;
  author: string;
  // Optional fixture metadata. A topology-only log cannot supply a diff.
  coauthor?: string;
  stats?: {
    changes: Change[];
    files: number;
    added: number;
    removed: number;
    date: string;
  };
  original?: string;
  /** Preserve visual identity when an unshared commit moves. */
  key: string;
}

export interface History {
  commits: Commit[];
  branches: Map<string, string>;
}

const HASH = /^[0-9a-f]{4,64}$/;
const REF = /^[A-Za-z0-9_][A-Za-z0-9_./-]*$/;

/** Parse a bounded, child-first log. Treat missing parents as boundaries,
 * never as proof that two branches have no common ancestor. */
export function parseLog(text: string): History {
  const rows = logRows(text);
  const commits: Commit[] = [];
  const branches = new Map<string, string>();
  const seen = new Set<string>();
  for (const { line, fields } of rows) {
    const [id, parentIds, refs, ...title] = fields;
    const parents = parentIds.split(' ').filter(Boolean);
    if (!HASH.test(id) || parents.some(p => !HASH.test(p)))
      throw new Error(
        `Invalid commit or parent ID on line ${line}. Copy the full row.`
      );
    if (seen.has(id))
      throw new Error(
        `Duplicate commit on line ${line}. Paste each commit once.`
      );
    if (parents.some(p => p === id || seen.has(p)))
      throw new Error(
        `Check the order on line ${line}. Paste the log with children before their parents.`
      );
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
          `Check the branch on line ${line}. Use unique local names with letters, digits, dots, underscores, slashes or hyphens.`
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
  if (!branches.size)
    throw new Error(
      'No local branch tips found. Include the first row from the command above.'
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

export type Change = [path: string, added: number, removed: number];
type ExampleRow = [
  id: string,
  parents: string,
  branch: string,
  author: string,
  subject: string,
  date: string,
  changes: Change[],
  coauthor?: string,
];

/** Only samples have file data. Derive the totals from the same changes
 * expanded on the canvas so the two views cannot disagree. */
export function example(rows: ExampleRow[]): History {
  const history = parseLog(
    rows.map(row => row.slice(0, 5).join('\t')).join('\n')
  );
  const details = new Map(rows.map(row => [row[0], row]));
  for (const commit of history.commits) {
    const row = details.get(commit.id);
    if (!row) continue;
    const [, , , , , date, changes, coauthor] = row;
    if (coauthor) commit.coauthor = coauthor;
    if (changes.length)
      commit.stats = {
        date,
        changes,
        files: changes.length,
        added: changes.reduce((total, [, plus]) => total + plus, 0),
        removed: changes.reduce((total, [, , minus]) => total + minus, 0),
      };
  }
  return history;
}

export const SAMPLE = example([
  [
    'ad761b8',
    '5b9e270',
    'feat/search',
    'Maya Chen',
    'Add shortcuts',
    'Dec 14',
    [
      ['Search.tsx', 22, 6],
      ['keys.ts', 14, 3],
      ['keys.test.ts', 12, 0],
    ],
    'Eli Brooks',
  ],
  [
    'c56e931',
    '4ac7e20',
    'fix/cart',
    'Nora Park',
    'Round totals',
    'Dec 13',
    [
      ['totals.ts', 8, 7],
      ['cart.test.ts', 8, 1],
    ],
    'Alex Diaz',
  ],
  [
    '5b9e270',
    '2da93c4',
    '',
    'Eli Brooks',
    'Rank results',
    'Dec 13',
    [
      ['rank.ts', 48, 19],
      ['rank.test.ts', 23, 5],
    ],
    'Maya Chen',
  ],
  [
    '906fb27',
    '73ae49d',
    'main',
    'Alex Diaz',
    'Ship v1.2',
    'Dec 12',
    [
      ['package.json', 1, 1],
      ['CHANGELOG.md', 7, 3],
    ],
  ],
  [
    '4ac7e20',
    '82a401e',
    '',
    'Nora Park',
    'Fix quantity',
    'Dec 12',
    [['Cart.tsx', 24, 15]],
  ],
  [
    '73ae49d',
    '82a401e',
    '',
    'Eli Brooks',
    'Update prices',
    'Dec 11',
    [
      ['prices.ts', 21, 12],
      ['catalog.json', 11, 7],
    ],
  ],
  [
    '2da93c4',
    '4fa803c',
    '',
    'Maya Chen',
    'Index products',
    'Dec 11',
    [
      ['catalog.ts', 41, 9],
      ['indexer.ts', 78, 3],
      ['index.test.ts', 23, 0],
    ],
  ],
  [
    '82a401e',
    '4fa803c',
    '',
    'Nora Park',
    'Add cart',
    'Dec 10',
    [
      ['Cart.tsx', 89, 0],
      ['cart.ts', 72, 3],
      ['Product.tsx', 55, 4],
    ],
    'Eli Brooks',
  ],
  [
    '4fa803c',
    '',
    '',
    'Alex Diaz',
    'Init store',
    'Dec 9',
    [
      ['package.json', 41, 0],
      ['App.tsx', 103, 0],
      ['store.css', 82, 0],
    ],
  ],
]);
export function ancestors(history: History, tip: string): Set<string> {
  const found = new Set([tip]);
  for (const c of [...history.commits].reverse()) {
    if (found.has(c.id)) for (const id of c.parents) found.add(id);
  }
  return found;
}

export const OPERATIONS = [
  'rebase',
  'merge',
  'cherry-pick',
  'squash',
  'revert',
] as const;
export type Operation = (typeof OPERATIONS)[number];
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
  upToDate?: boolean;
}

// A log with one local branch can still be inspected and reverted. A
// cherry-pick also works if the pasted range contains a separate line.
function singleBranchPick(history: History, operation: Operation) {
  const [head] = history.branches.values();
  const ours = ancestors(history, head);
  return history.commits.findLast(
    c => c.parents.length < 2 && (operation === 'revert') === ours.has(c.id)
  )?.id;
}

export function supportsOperation(history: History, op: Operation) {
  return (
    history.branches.size > 1 ||
    op === 'revert' ||
    (op === 'cherry-pick' && !!singleBranchPick(history, op))
  );
}

export function initial(history: History, operation: Operation): Request {
  const [main, topic] = history.branches.keys();
  if (!topic)
    return {
      operation,
      branch: main,
      target: '',
      pick:
        singleBranchPick(history, operation) ??
        history.branches.get(main) ??
        '',
    };
  const [branch, target] =
    operation === 'rebase' ? [topic, main] : [main, topic];
  return {
    operation,
    branch,
    target,
    pick: history.branches.get(operation === 'revert' ? main : topic) ?? '',
  };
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
  if (!head) return blocked('Choose a local branch.');
  const ours = ancestors(history, head);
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
  if (operation === 'cherry-pick' || operation === 'revert') {
    const source = history.commits.find(c => c.id === pick);
    if (!source) return blocked('Select a commit on the graph.');
    if (source.parents.length > 1)
      return blocked(
        'Pick a non-merge commit. A merge needs a mainline parent.'
      );
    affected = [source];
    if (operation === 'revert') {
      if (!ours.has(pick))
        return blocked(`Choose a commit on ${branch} to revert.`);
      add(`Revert "${source.subject}"`, [head]);
      summary = `Add a commit that undoes this change on ${branch}. The original stays in place.`;
      if (HASH.test(pick)) command = `git revert ${pick}`;
    } else {
      if (ours.has(pick))
        return {
          ...blocked(`That commit is already on ${branch}.`),
          upToDate: true,
        };
      const copy = add(source.subject, [head], undefined, source.author);
      copy.original = source.id;
      copy.coauthor = source.coauthor;
      summary = `Copy this change onto ${branch}. The original stays in place.`;
      if (HASH.test(source.id)) command = `git cherry-pick ${pick}`;
    }
  } else {
    if (!other || branch === target)
      return blocked('Choose two different branches.');
    const theirs = ancestors(history, other);
    if (![...ours].some(id => theirs.has(id) && known.has(id)))
      return blocked(
        'No common ancestor in this log. Include the fork point to compare these branches.'
      );
    const unique = (a: Set<string>, b: Set<string>) =>
      history.commits.filter(c => a.has(c.id) && !b.has(c.id));
    if (ours.has(other))
      return {
        ...blocked(`${branch} already includes ${target}.`),
        upToDate: true,
      };
    if (operation === 'squash') {
      affected = unique(theirs, ours);
      add(`Squash ${target}`, [head]);
      summary = `Combine ${commitCount(affected.length)} into one commit on ${branch}. Keep ${target} intact.`;
      command = `git merge --squash ${target} && git commit`;
    } else if (operation === 'merge') {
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
        const replay = add(
          commit.subject,
          [base],
          shared.has(commit.id) ? undefined : commit.key,
          commit.author
        );
        replay.original = commit.id;
        replay.coauthor = commit.coauthor;
        base = replay.id;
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
