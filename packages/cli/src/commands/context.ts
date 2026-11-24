/* What every command is handed. */

import type { Rule } from '@drawsmith/core';
import type { DrawingOptions, MarkOptions } from '@drawsmith/core/svg';
import type { CliIo, Input } from '../files';
import type { Printer } from '../printer';

export interface Context {
  io: CliIo;
  printer: Printer;
  /** The inputs, sorted, standard input first. */
  inputs: Input[];
  /** What `run` was given beyond the command line. */
  options: CliRunOptions;
}

/**
 * What a host calling `run` from code may give beyond the command line:
 * the drawing's options (see `DrawingOptions`), which `render` and
 * `layout` draw and lay out with (a `--theme` file wins over `theme`,
 * and `icons` replaces the built-in icons, which are drawn with when none
 * are given),
 * and whose `shapes` give `convert --to mermaid` each host shape's
 * stand-in,
 * the marks `render` draws (see `MarkOptions`; a `--marks` file wins over
 * `marks`), and
 * the host's own rules, which `check` runs over every input it reads,
 * reporting what they find as errors among its other problems. Lists that
 * cannot be used are a usage mistake (exit 2), named problem by problem.
 */
export interface CliRunOptions extends DrawingOptions, MarkOptions {
  /** The host's own checks on a document; see `Rule`. */
  rules?: readonly Rule[] | undefined;
}
