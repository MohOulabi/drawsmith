import { kindCalled, regionParts } from '../describe/parts';
import type { Kind } from '../kinds/kind';
import type { DiagramDoc, DiagramGroup } from '../model/types';
import {
  functionsProblem,
  listProblems,
  type Registry,
  registryFor,
} from './registry';

/** One problem a host extension reports: where, a stable code of the host's
 *  choosing, and a sentence for people. The same shape as the engine's own
 *  issues and notes. */
export interface Finding {
  /** A path from the document root, as `nodes[3].meta.owner`; empty for the
   *  document itself. */
  path: string;
  /** Stable, so tools may branch on it. */
  code: string;
  /** For people. Not stable. */
  message: string;
}

/**
 * A host's own constraint on a document ("every service needs an owner").
 * `check` is pure: it reads the document and returns what breaks the rule,
 * or nothing. It must never change the document; a rule reports, it does
 * not repair, and a document that breaks a rule is still a valid document.
 */
export interface Rule {
  /** `custom:<name>`. */
  readonly name: string;
  check(doc: DiagramDoc): readonly Finding[];
}

/** A finding from `runRules`, with the rule that made it. */
export interface RuleReport extends Finding {
  rule: string;
}

/** The code `runRules` reports when a rule throws or returns something that
 *  is not a list of findings. */
export const RULE_FAILED = 'rule-failed' as const;

/** The rules a host gave, by name. */
export type RuleRegistry = Registry<Rule>;

/** Why a rule cannot be used, or undefined when it can. */
export function ruleProblem(rule: Rule): string | undefined {
  return functionsProblem(rule, ['check']);
}

/** Every problem that keeps a list of rules from being used.
 *  @internal */
export function ruleListProblems(list: unknown): string[] {
  return listProblems('rules', list, ruleProblem);
}

/** The registry for a host's list of rules; see `registryFor`.
 *  @internal */
export const ruleRegistry: (list?: readonly Rule[]) => RuleRegistry =
  /* @__PURE__ */ registryFor('rules', ruleProblem);

function isFinding(value: unknown): value is Finding {
  const f = value as Finding | null;
  return (
    !!f &&
    typeof f.path === 'string' &&
    typeof f.code === 'string' &&
    typeof f.message === 'string'
  );
}

/** What `runRules` takes besides the document and the rules. */
export interface RunRulesOptions {
  /** The host's kinds: each kind's `rules` are run over every unit of
   *  the kind the document holds, after the rules given. */
  readonly kinds?: readonly Kind[];
}

/** What one rule found in `doc`, each path passed through `place`. */
function runOne(
  out: RuleReport[],
  name: string,
  check: (doc: DiagramDoc) => readonly Finding[],
  doc: DiagramDoc,
  place: (path: string) => string
): void {
  let found: unknown;
  try {
    found = check(doc);
  } catch (e) {
    out.push({
      rule: name,
      path: place(''),
      code: RULE_FAILED,
      message: `The rule threw: ${String(e)}`,
    });
    return;
  }
  if (!Array.isArray(found) || !found.every(isFinding)) {
    out.push({
      rule: name,
      path: place(''),
      code: RULE_FAILED,
      message: 'The rule did not return a list of findings.',
    });
    return;
  }
  for (const { path, code, message } of found)
    out.push({ rule: name, path: place(path), code, message });
}

const SAME = (path: string): string => path;

/** A path in `part`, the document of the region `group` of `doc`, as a
 *  path in `doc`: an element's by its id, and anything else the
 *  region's own group. */
function inWhole(
  doc: DiagramDoc,
  part: DiagramDoc,
  group: DiagramGroup
): (path: string) => string {
  return path => {
    const m = /^(nodes|edges|groups)\[(\d+)\](.*)$/.exec(path);
    if (m) {
      const key = m[1] as 'nodes' | 'edges' | 'groups';
      const el = (part[key] ?? [])[Number(m[2])];
      const at = el ? (doc[key] ?? []).findIndex(x => x.id === el.id) : -1;
      if (at >= 0) return `${key}[${at}]${m[3]}`;
    }
    return `groups[${(doc.groups ?? []).indexOf(group)}]`;
  };
}

/**
 * Runs each of `rules` over `doc`, in order, and returns what they found,
 * then with `kinds` each kind's own rules over each unit of the kind the
 * document holds: the document itself when it is of the kind, and each
 * region whose rule names it that is not hidden, given its own part (`KindRule`), each
 * reported as `<kind>/<name>` with paths in `doc`.
 * A rule that throws, or returns anything but a list of findings, is
 * reported as one `rule-failed` finding at the root, or at the region's
 * group; the others still run.
 * Throws, running nothing, when the list cannot be used (a rule that is
 * not one, or a name used twice), with a message naming every problem.
 */
export function runRules(
  doc: DiagramDoc,
  rules: readonly Rule[],
  options: RunRulesOptions = {}
): RuleReport[] {
  const out: RuleReport[] = [];
  for (const { name, check } of ruleRegistry(rules).list())
    runOne(out, name, check, doc, SAME);
  const kinds = options.kinds;
  if (!Array.isArray(kinds) || !kinds.some(k => k?.rules)) return out;
  const units: [Kind, DiagramDoc, (path: string) => string][] = [];
  const whole = kindCalled(kinds, doc.kind);
  if (whole) units.push([whole, doc, SAME]);
  for (const part of regionParts(doc, kinds).parts) {
    const kind = kindCalled(kinds, part.group.layout?.name);
    if (kind) units.push([kind, part.doc, inWhole(doc, part.doc, part.group)]);
  }
  for (const [kind, unit, place] of units)
    for (const [short, rule] of Object.entries(kind.rules ?? {}))
      if (typeof rule?.check === 'function')
        runOne(out, `${kind.name}/${short}`, d => rule.check(d), unit, place);
  return out;
}
