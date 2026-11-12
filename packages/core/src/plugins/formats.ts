import type { DiagramDoc } from '../model/types';
import { createRegistry, functionsProblem, type Registry } from './registry';
import type { Finding } from './rules';

/** What a format's `parse` gives back. */
export interface ParseResult {
  /** A document, or anything `coerceDoc` accepts: the caller coerces it, so
   *  a format need not fill in defaults or repair what it reads. */
  doc: unknown;
  /** What the format could not read or had to guess, with paths into its
   *  own input where it has them. */
  warnings: readonly Finding[];
}

/**
 * A file format that reads into a document, and optionally writes one out:
 * an importer and an exporter in one object. Text only for now; all three
 * functions are synchronous, pure and must not throw for any input they
 * accept in `detect`.
 */
export interface Format {
  /** `custom:<name>`. */
  readonly name: string;
  /** Whether `text` looks like this format. Cheap: it may be called on
   *  every paste. */
  detect(text: string): boolean;
  /** Reads `text` into a document. */
  parse(text: string): ParseResult;
  /** Writes a document as text. Absent: the format is import only. */
  serialize?(doc: DiagramDoc): string;
}

/** The formats a host registered. */
export type FormatRegistry = Registry<Format>;

/** Why a format cannot be registered, or undefined when it can. */
export function formatProblem(format: Format): string | undefined {
  return functionsProblem(format, ['detect', 'parse'], ['serialize']);
}

/** A new registry with no formats. */
export function createFormatRegistry(): FormatRegistry {
  return createRegistry('Format', formatProblem);
}

/** A registry for apps that need only one. Nothing reads it unless given it. */
export const defaultFormatRegistry: FormatRegistry =
  /* @__PURE__ */ createFormatRegistry();

/** Registers a format, in `registry` or the default one. */
export function registerFormat(
  format: Format,
  registry: FormatRegistry = defaultFormatRegistry
): void {
  registry.register(format);
}

/** The first format in `registry`, in the order registered, whose `detect`
 *  accepts `text`; undefined when none does. A `detect` that throws counts
 *  as no. */
export function detectFormat(
  text: string,
  registry: FormatRegistry
): Format | undefined {
  return registry.list().find(format => {
    try {
      return format.detect(text) === true;
    } catch {
      return false;
    }
  });
}
