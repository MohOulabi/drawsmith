import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { EXAMPLES } from '~/examples';
import { sayLines } from '~/lib/code-notation';
import { diskPath, filesOfEntry } from '~/lib/example-files';
import { readFile } from '~/lib/highlight';
import { LinesButton } from './code-notes';
import { filesOf } from './example';

/** The tabs an example shows by file, as `Example` names them. */
function shownFiles(name: string): string[] {
  const entry = EXAMPLES[name];
  if (!entry) throw new Error(`Lines: no example is named ${name}`);
  const listed = filesOfEntry(entry).map(f => f.path);
  return entry.folder ? listed : filesOf(listed);
}

/**
 * A step pointing at lines of the page's example, by a mark named in the
 * file itself (`// [!mark save]`), so the words never go stale when lines
 * move. It reads as "`app/page.tsx`, the marked lines 12 to 18", and
 * pressing it shows those lines in the example's code. A mark or a file
 * the example does not have stops the build.
 */
export function Lines({
  example,
  file,
  mark,
}: {
  /** The example on this page, by the name `<Example>` is given. */
  example: string;
  /** The file, as its tab names it. */
  file: string;
  /** The mark's name in that file. */
  mark: string;
}) {
  const entry = EXAMPLES[example];
  if (!entry) throw new Error(`Lines: no example is named ${example}`);
  if (!shownFiles(example).includes(file))
    throw new Error(`Lines: example ${example} shows no file ${file}`);
  const text = readFileSync(
    join(process.cwd(), 'examples', diskPath(example, entry, file)),
    'utf8'
  );
  const lang = file.slice(file.lastIndexOf('.') + 1);
  const lines = readFile(text.replace(/\n$/, ''), lang, file).marks.get(mark);
  if (!lines?.length)
    throw new Error(`Lines: ${file} of ${example} has no mark ${mark}`);
  return (
    <LinesButton
      example={example}
      file={file}
      lines={[...lines]}
      said={`the marked ${sayLines(lines)}`}
    />
  );
}
