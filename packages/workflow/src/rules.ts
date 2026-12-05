/* The rules a flow meets, as core's rules (`Rule`) whose findings name the
   step and the port, and `runStepRules`, which runs them as `runRules` does
   and keeps those two. A rule reports and never repairs. */

import {
  type DiagramDoc,
  type Id,
  type Rule,
  type RuleReport,
  runRules,
} from '@drawsmith/core';
import { stepName } from './connect';
import { type Flow, readFlow } from './flow';
import type { StepFinding, StepReport, StepRule, StepTypes } from './types';

/** The start of the rule names of the types `defineSteps` made:
 *  `custom:workflow/`, then the namespace when they have one. */
const PREFIXES = new WeakMap<StepTypes, string>();

/** The rule names' start for types kept under `namespace`, remembered for
 *  `hasStart`. */
export function rulePrefix(
  stepTypes: StepTypes,
  namespace: string | undefined
): string {
  const prefix =
    namespace === undefined
      ? 'custom:workflow/'
      : `custom:workflow/${namespace}/`;
  PREFIXES.set(stepTypes, prefix);
  return prefix;
}

/** The steps a flow starts from: those with no ins. */
function startsOf(flow: Flow): Id[] {
  return [...flow.steps.values()]
    .filter(s => s.ports.ins.length === 0)
    .map(s => s.node.id);
}

/** A step no start reaches. Silent when there is no start, which
 *  `hasStart` reports. */
export function reachableRule(stepTypes: StepTypes, prefix: string): StepRule {
  return {
    name: `${prefix}reachable`,
    check(doc) {
      const flow = readFlow(stepTypes, doc);
      const reached = new Set(startsOf(flow));
      if (reached.size === 0) return [];
      const queue = [...reached];
      for (let i = 0; i < queue.length; i++)
        for (const e of flow.edges)
          if (e.from === queue[i] && !reached.has(e.to)) {
            reached.add(e.to);
            queue.push(e.to);
          }
      const out: StepFinding[] = [];
      for (const s of flow.steps.values())
        if (!reached.has(s.node.id))
          out.push({
            path: `nodes[${s.index}]`,
            code: 'unreachable',
            message: stepTypes.labels.findings.unreachable({
              step: stepName(stepTypes, s.node),
              port: '',
            }),
            step: s.node.id,
          });
      return out;
    },
  };
}

/** A port marked `required` with no line in the flow. */
export function requiredPortsRule(
  stepTypes: StepTypes,
  prefix: string
): StepRule {
  return {
    name: `${prefix}required-ports`,
    check(doc) {
      const flow = readFlow(stepTypes, doc);
      const out: StepFinding[] = [];
      for (const s of flow.steps.values()) {
        const id = s.node.id;
        const missing = [
          ...s.ports.ins
            .filter(p => p.required && flow.in(id, p.name).length === 0)
            .map(p => p.name),
          ...s.ports.outs
            .filter(p => p.required && flow.out(id, p.name).length === 0)
            .map(p => p.name),
        ];
        for (const port of missing)
          out.push({
            path: `nodes[${s.index}]`,
            code: 'port-unconnected',
            message: stepTypes.labels.findings['port-unconnected']({
              step: stepName(stepTypes, s.node),
              port: stepTypes.labelOf(s.stepType, port),
            }),
            step: id,
            port,
          });
      }
      return out;
    },
  };
}

/** The rule that a document with steps has a start, a step with no ins.
 *  Not in `pack.rules`: a host that wants it adds it. Its name is
 *  `custom:workflow/has-start`, with the types' namespace after
 *  `workflow/` when they have one. */
export function hasStart(stepTypes: StepTypes): StepRule {
  return {
    name: `${PREFIXES.get(stepTypes) ?? 'custom:workflow/'}has-start`,
    check(doc) {
      const flow = readFlow(stepTypes, doc);
      if (flow.steps.size === 0 || startsOf(flow).length > 0) return [];
      return [
        {
          path: '',
          code: 'no-start',
          message: stepTypes.labels.findings['no-start']({
            step: '',
            port: '',
          }),
        },
      ];
    },
  };
}

/** Whether `value` looks like a rule, so it can be watched; anything else
 *  is passed to `runRules` as it is, to be refused there. */
function isRule(value: unknown): value is Rule {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as Rule).check === 'function'
  );
}

/**
 * Runs `rules` over `doc` as core's `runRules` does, in the same order,
 * with the same `rule-failed` reports and the same error for a list that
 * cannot be used, and keeps each finding's `step` and `port`. Each rule is
 * watched for what it returns, `runRules` is called once, and each report
 * is matched to its finding by rule and place.
 */
export function runStepRules(
  doc: DiagramDoc,
  rules: readonly Rule[]
): StepReport[] {
  const returned = new Map<string, unknown>();
  const watched = rules.map((rule): Rule => {
    if (!isRule(rule)) return rule;
    return {
      name: rule.name,
      check(d) {
        const found = rule.check(d);
        returned.set(rule.name, found);
        return found;
      },
    };
  });
  const reports: RuleReport[] = runRules(doc, watched);
  const counts = new Map<string, number>();
  return reports.map(report => {
    const found = returned.get(report.rule);
    if (!Array.isArray(found)) return report;
    const i = counts.get(report.rule) ?? 0;
    const finding = found[i] as StepFinding | undefined;
    if (
      !finding ||
      finding.path !== report.path ||
      finding.code !== report.code ||
      finding.message !== report.message
    )
      return report;
    counts.set(report.rule, i + 1);
    const out: StepReport = { ...report };
    if (typeof finding.step === 'string') out.step = finding.step;
    if (typeof finding.port === 'string') out.port = finding.port;
    return out;
  });
}
