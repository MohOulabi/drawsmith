/* What every command is handed. */

import type { SceneTransform } from '@drawsmith/core/svg';
import type { CliIo, Input } from '../files';
import type { Printer } from '../printer';

export interface Context {
  io: CliIo;
  printer: Printer;
  /** The inputs, sorted, standard input first. */
  inputs: Input[];
  /** What `run` was given beyond the command line. */
  options: RunOptions;
}

/** What a host calling `run` from code may give beyond the command line. */
export interface RunOptions {
  /** The host's own drawing, applied to every scene `render` draws: see
   *  `SceneTransform` in `@drawsmith/core/svg`. */
  transformScene?: SceneTransform;
}
