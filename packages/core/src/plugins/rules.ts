import type { DiagramDoc } from '../model/types';
import { createRegistry, functionsProblem, type Registry } from './registry';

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

/** The rules a host registered. */
export type RuleRegistry = Registry<Rule>;

/** Why a rule cannot be registered, or undefined when it can. */
export function ruleProblem(rule: Rule): string | undefined {
  return functionsProblem(rule, ['check']);
}

/** A new registry with no rules. */
export function createRuleRegistry(): RuleRegistry {
  return createRegistry('Rule', ruleProblem);
}

/** A registry for apps that need only one. Nothing reads it unless given it. */
export const defaultRuleRegistry: RuleRegistry =
  /* @__PURE__ */ createRuleRegistry();

/** Registers a rule, in `registry` or the default one. */
export function registerRule(
  name: string,
  check: Rule['check'],
  registry: RuleRegistry = defaultRuleRegistry
): void {
  registry.register({ name, check });
}

function isFinding(value: unknown): value is Finding {
  const f = value as Finding | null;
  return (
    !!f &&
    typeof f.path === 'string' &&
    typeof f.code === 'string' &&
    typeof f.message === 'string'
  );
}

/**
 * Runs every rule in `registry` over `doc`, in the order registered, and
 * returns what they found. A rule that throws, or returns anything but a
 * list of findings, is reported as one `rule-failed` finding at the root;
 * the others still run.
 */
export function runRules(
  doc: DiagramDoc,
  registry: RuleRegistry
): RuleReport[] {
  const out: RuleReport[] = [];
  for (const { name, check } of registry.list()) {
    let found: unknown;
    try {
      found = check(doc);
    } catch (e) {
      out.push({
        rule: name,
        path: '',
        code: RULE_FAILED,
        message: `The rule threw: ${String(e)}`,
      });
      continue;
    }
    if (!Array.isArray(found) || !found.every(isFinding)) {
      out.push({
        rule: name,
        path: '',
        code: RULE_FAILED,
        message: 'The rule did not return a list of findings.',
      });
      continue;
    }
    for (const { path, code, message } of found)
      out.push({ rule: name, path, code, message });
  }
  return out;
}
