/* Writing one output for an input, through the plan that refuses to write
   over an input or twice to one file. */

import {
  type Input,
  type OutputPlan,
  shownPath,
  systemReason,
  writeOutput,
} from '../files';
import type { Problem } from '../report';
import type { Context } from './context';

/**
 * Writes `data` to `path` (or standard output for standard input), adding
 * what was written to `outputs` or why not to `problems`. False when it
 * was not written.
 */
export async function writePlanned(
  ctx: Context,
  plan: OutputPlan | undefined,
  input: Input,
  path: string | undefined,
  data: string | Uint8Array,
  outputs: string[],
  problems: Problem[]
): Promise<boolean> {
  if (path === undefined) {
    ctx.io.stdout(data);
    outputs.push('-');
    return true;
  }
  const refused = plan?.claim(path, input, ctx.io.cwd);
  if (refused) {
    problems.push({ severity: 'error', ...refused });
    return false;
  }
  try {
    await writeOutput(path, data);
    outputs.push(shownPath(path, ctx.io.cwd));
    return true;
  } catch (error) {
    problems.push({
      severity: 'error',
      code: 'write-failed',
      message: `Could not write ${shownPath(path, ctx.io.cwd)}: ${systemReason(error)}.`,
    });
    return false;
  }
}
