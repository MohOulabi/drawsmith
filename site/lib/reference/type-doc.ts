/*
 * The shape of a name of the API opened out, and the plain helpers that
 * read it, with no TypeScript compiler: what the pages use. The compiler
 * runs once, before the build, in `scripts/reference-data.ts`.
 */

/** The published entries the reference reads, by the name a host imports,
 *  with their declaration files from the repository's root. */
export const ENTRIES: Readonly<Record<string, string>> = {
  '@drawsmith/react': 'packages/react/dist/index.d.ts',
  '@drawsmith/react/server': 'packages/react/dist/server.d.ts',
  '@drawsmith/react/edit': 'packages/react/dist/edit.d.ts',
  '@drawsmith/core': 'packages/core/dist/index.d.ts',
  '@drawsmith/core/svg': 'packages/core/dist/svg/index.d.ts',
  '@drawsmith/core/layout': 'packages/core/dist/layout/index.d.ts',
  '@drawsmith/core/mermaid': 'packages/core/dist/mermaid/index.d.ts',
  '@drawsmith/core/render': 'packages/core/dist/render/index.d.ts',
  '@drawsmith/dom': 'packages/dom/dist/index.d.ts',
  '@drawsmith/dom/edit': 'packages/dom/dist/edit.d.ts',
  '@drawsmith/workflow': 'packages/workflow/dist/index.d.ts',
  '@drawsmith/workflow/run': 'packages/workflow/dist/run/index.d.ts',
  '@drawsmith/workflow/edit': 'packages/workflow/dist/edit/index.d.ts',
};

/** One member of a union, with what it means. */
export interface UnionMember {
  /** The member as written: `'fresh'`, or a type's name. */
  value: string;
  about: string;
  /** For a member that is an object type: the fields it carries. */
  fields?: Member[];
}

/** A parameter, a field or a return value, opened out. */
export interface Member {
  name: string;
  /** The type as the declarations write it. */
  type: string;
  optional: boolean;
  about: string;
  /** The default, as the comment states it. */
  default?: string;
  /** The interface it is inherited from, when not its own. */
  from?: string;
  /** For an object type of the API: its fields, one level down. */
  open?: Member[];
  /** The name of the object type `open` holds the fields of. */
  openName?: string;
  /** For a function: its parameters and what it returns. */
  call?: { params: Member[]; returns: string };
  /** For a union: its members. */
  union?: UnionMember[];
  /** Stands for every field the type takes from React's or the DOM's
   *  types, which `type` names: they are documented there. */
  foreign?: true;
}

/** A name of the API, opened out. */
export interface TypeDoc {
  name: string;
  /** The entry it is imported from. */
  entry: string;
  kind: 'component' | 'hook' | 'function' | 'interface' | 'type' | 'value';
  about: string;
  /** The declaration as one line of TypeScript. */
  signature: string;
  /** A function's parameters. */
  params: Member[];
  /** What a function returns. */
  returns?: Member;
  /** An object type's fields, own and inherited. */
  fields: Member[];
  /** A union's members. */
  union: UnionMember[];
}

/** The first sentence of a comment. */
export function firstSentence(about: string): string {
  const flat = about.replace(/\s+/g, ' ').trim();
  const end = /[.:](?=\s+[A-Z`(]|$)/.exec(flat);
  return end ? flat.slice(0, end.index + 1) : flat;
}
