// Running axe in the page, as every browser check does: the library put
// into the page once, run over the page or over one part of it, and what
// it found given back in a few words a failing check can print.

import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

/** axe's own script, read once when first needed. */
let source: string | undefined;

/** What runs a script in the page and gives its value back. */
interface Evaluates {
  evaluate<T>(expression: string): Promise<T>;
}

/** One rule axe found broken, with how many elements and the first few
 *  of them. */
export interface AxeViolation {
  readonly id: string;
  readonly nodes: number;
  readonly help: string;
  readonly targets: string;
}

/**
 * What axe finds broken in `scope`, a script expression for the element
 * to run over (the whole page by default), after putting axe into the page
 * if it is not there yet.
 */
export async function axeViolations(
  page: Evaluates,
  scope = 'document'
): Promise<AxeViolation[]> {
  source ??= readFileSync(
    createRequire(import.meta.url).resolve('axe-core/axe.min.js'),
    'utf8'
  );
  if (!(await page.evaluate<boolean>("typeof axe !== 'undefined'")))
    await page.evaluate(`(0, eval)(${JSON.stringify(source)})`);
  return page.evaluate<AxeViolation[]>(
    `axe.run(${scope}, { resultTypes: ['violations'] }).then(r => r.violations.map(v => ({ id: v.id, nodes: v.nodes.length, help: v.help, targets: v.nodes.slice(0, 3).map(n => n.target.join(' ')).join(' | ') })))`
  );
}

/** A violation in a few words: the rule, how many, and where. */
export function describeViolation(v: AxeViolation): string {
  return `${v.id} x${v.nodes}: ${v.targets}`;
}
