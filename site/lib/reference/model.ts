import type { TypeDoc } from './type-doc';

/*
 * The reference area as it is drawn: every package, its pages, their
 * groups and every entry, each with what the code says about it. Made
 * once before the build by `scripts/reference-data.ts` and read by the
 * pages, the name index and the site's check, with no compiler.
 */

/** Where a default printed on a page comes from in the code. */
export interface DefaultSource {
  /** The value as the code writes it. */
  value: string;
  /** The file, from the repository's root, and the line it is on. */
  file: string;
  line: number;
  /** How the code states it: a `@default` tag, a parameter's own
   *  default, a destructuring default, or a fallback after `??`. */
  how: 'tag' | 'parameter' | 'destructuring' | 'fallback';
}

/** One value of a closed list, with what the code says it means. */
export interface ListValue {
  value: string;
  about: string;
}

/** A closed list an entry is, or holds: its values, and what
 *  COMPATIBILITY.md says about it. */
export interface ClosedList {
  values: ListValue[];
  /** `May grow` or `Fixed`, as COMPATIBILITY.md lists it, when it does. */
  growth?: string;
  /** What to do with a value you do not know, from the same row. */
  unknown?: string;
}

/** A page or example that uses a name. */
export interface UsedIn {
  title: string;
  href: string;
}

/** One entry of the reference. */
export interface RefItem {
  name: string;
  /** The entry it is imported from. */
  entry: string;
  /** The other entries that export it too. */
  alsoFrom: string[];
  /** Its home, when this item only points there: a name another package
   *  declares and this entry passes on. */
  passedOn?: { href: string; entry: string };
  kind: 'function' | 'component' | 'hook' | 'type' | 'constant' | 'class';
  /** The one sentence from its doc comment, or empty. */
  sentence: string;
  /** Everything the code says about it, opened out. Absent when only
   *  passed on. */
  doc?: TypeDoc;
  /** What its doc comment says it throws, or that it never throws. */
  throws: string[];
  /** The defaults printed, by the path of the parameter or field they
   *  belong to (`options.colors`, `props.mode`). */
  defaults: Record<string, DefaultSource>;
  /** The closed list it is, when it is one. */
  list?: ClosedList;
  usedIn: UsedIn[];
}

/** One group of a page. */
export interface RefGroupModel {
  title: string;
  id: string;
  items: RefItem[];
}

/** One page, with its groups. */
export interface RefPageModel {
  slug: string;
  title: string;
  about: string;
  address: string;
  groups: RefGroupModel[];
  extra?: string;
  /** The page of the same package this one was split from. */
  splitFrom?: string;
}

/** One entry point, as the hub lists it. */
export interface RefEntryModel {
  name: string;
  loads: string;
  /** How many names it exports. */
  count: number;
  /** The pages its names are on. */
  pages: string[];
}

/** One package, with its hub's facts and its pages. */
export interface RefPackageModel {
  id: string;
  name: string;
  about: string;
  install: string;
  address: string;
  entries: RefEntryModel[];
  pages: RefPageModel[];
  /** The guides that use the package, by the links and imports they
   *  hold. */
  usedIn: UsedIn[];
}

/** One flag of a command, from its help. */
export interface CliFlag {
  flags: string;
  /** Its anchor on the page. */
  id: string;
  about: string;
}

/** One command of the command line, from its help. */
export interface CliCommand {
  name: string;
  id: string;
  /** The first line of its help. */
  title: string;
  usage: string;
  /** The words after its usage line, before its options. */
  about: string;
  flags: CliFlag[];
  /** Lines of the help after the options, as written. */
  after: string;
}

/** The whole reference area. */
export interface ReferenceModel {
  packages: RefPackageModel[];
  cli: CliCommand[];
  /** Names with no doc comment, or one that reads as a note to the code's
   *  own authors, by package and page. */
  undescribed: { pkg: string; page: string; name: string; entry: string }[];
  /** Names no group of the catalog took. The check fails on any. */
  unplaced: { entry: string; name: string }[];
  /** How many public exports the entries have, each counted once per
   *  entry that exports it. */
  exports: number;
}

/** The anchor of an entry on its page: the name itself. */
export function itemId(name: string): string {
  return name;
}

/** The anchor of a field or parameter of an entry. */
export function memberId(name: string, ...path: string[]): string {
  return [name, ...path].join('.');
}

/** The kind of an entry, in words. */
export const KIND_WORDS: Record<RefItem['kind'], string> = {
  function: 'function',
  component: 'component',
  hook: 'hook',
  type: 'type',
  constant: 'constant',
  class: 'class',
};
