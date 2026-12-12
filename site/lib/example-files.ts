/** Whether a file of an example is code a developer writes (and so may be
 *  the tab that opens), rather than data it reads. */
export function isCodeFile(file: string): boolean {
  return /\.(tsx|ts|jsx|js)$/.test(file);
}

/** What a file of an example says about itself, beside its path. */
export type FileTagName = 'new' | 'changed' | 'add';

/** A file of a folder example, at the path the reader has it at. */
export interface ExampleFile {
  /** Its path in the reader's app, which is its path in the folder. */
  path: string;
  /** The reader makes it (`new`), changes one they have (`changed`), or
   *  adds its marked lines to one they have (`add`). */
  tag?: FileTagName;
  /** What the reader puts in its place, for a file that stands in for
   *  something of theirs ("your database"). Shown last. */
  standIn?: string;
}

/** The app an example's files are for: a React app made with Vite, the
 *  default, the same app's files for Next.js or for TanStack Start, the
 *  server files the app calls, or a page made with Vite and no framework
 *  (`plain`). */
export type ExampleHost = 'vite' | 'next' | 'tanstack' | 'server' | 'plain';

/** The part of an example entry that says which files it has. */
export interface ExampleFiles {
  folder?: boolean;
  /** The example whose folder holds these files, for a second entry of
   *  one folder: the Next.js files beside a Vite app's. */
  in?: string;
  files: readonly (string | ExampleFile)[];
}

/** The folder under `site/examples` that holds an entry's files: its own,
 *  or the one its `in` names. */
export function folderOf(name: string, entry: ExampleFiles): string {
  return entry.in ?? name;
}

/** An entry's files as `ExampleFile`s, in the order its tabs show them:
 *  as listed, with stand-ins after the rest. */
export function filesOfEntry(entry: ExampleFiles): ExampleFile[] {
  const all = entry.files.map(f => (typeof f === 'string' ? { path: f } : f));
  return [...all.filter(f => !f.standIn), ...all.filter(f => f.standIn)];
}

/** The path under `site/examples` of a file an entry lists. A folder
 *  example's files are in the folder named as the example. */
export function diskPath(
  name: string,
  entry: ExampleFiles,
  file: string
): string {
  return entry.folder ? `${folderOf(name, entry)}/${file}` : file;
}
