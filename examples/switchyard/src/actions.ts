import { type Commit, type History, plan, type Request } from './history';

export function tipsAt(history: History, id: string) {
  return [...history.branches]
    .filter(([, tip]) => tip === id)
    .map(([name]) => name);
}

/** The gesture has a direction. Merge updates the destination, whereas
 * rebase moves the source. Reuse the planner for shared refs and boundaries. */
export function actionsFor(
  history: History,
  commit: Commit,
  destination: string,
  source = tipsAt(history, commit.id)[0]
) {
  const requests: Request[] = [];
  const pick = commit.id;
  if (
    source &&
    history.branches.get(source) === pick &&
    source !== destination
  ) {
    requests.push(
      { operation: 'merge', branch: destination, target: source, pick },
      { operation: 'squash', branch: destination, target: source, pick },
      { operation: 'rebase', branch: source, target: destination, pick }
    );
  }
  if (commit.parents.length < 2) {
    const other =
      [...history.branches.keys()].find(name => name !== destination) ?? '';
    requests.push(
      { operation: 'cherry-pick', branch: destination, target: other, pick },
      { operation: 'revert', branch: destination, target: other, pick }
    );
  }
  return requests.filter(request => !plan(history, request).issue);
}
