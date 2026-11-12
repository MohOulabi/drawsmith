/* What every command is handed. */

import type { CliIo, Input } from '../files';
import type { Printer } from '../printer';

export interface Context {
  io: CliIo;
  printer: Printer;
  /** The inputs, sorted, standard input first. */
  inputs: Input[];
}
