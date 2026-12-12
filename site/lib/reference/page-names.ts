import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { namesInCode } from './names';

/*
 * The names a page has in view, for a member it names alone: those in its
 * own source, and those in the files of each example it shows, which the
 * reader sees beside its words. A page's source is all the MDX plugins and
 * the site's check have, so the examples' files are found from the lists
 * under `site/examples` read as text (`<name>: { ..., files: [...] }`, as
 * `build-model.ts` reads them for "Used in"), never by loading the
 * examples, which are components.
 */

const EXAMPLES = join(process.cwd(), 'examples');

let filesByExample: Map<string, string[]> | undefined;

/** Every example's files, by its name, as paths under `site/examples`. */
function exampleFiles(): Map<string, string[]> {
  if (filesByExample) return filesByExample;
  filesByExample = new Map();
  if (!existsSync(EXAMPLES)) return filesByExample;
  for (const list of readdirSync(EXAMPLES).filter(f => f.endsWith('.ts'))) {
    const text = readFileSync(join(EXAMPLES, list), 'utf8');
    const starts = [...text.matchAll(/^ {2}'?([a-z0-9-]+)'?: \{$/gm)];
    starts.forEach((m, i) => {
      const name = m[1] ?? '';
      const block = text.slice(m.index, starts[i + 1]?.index ?? text.length);
      const listed = /\bfiles: \[([\s\S]*?)\n? *\]/.exec(block)?.[1] ?? '';
      const folder = /\bfolder: true\b/.test(block)
        ? (/\bin: '([^']+)'/.exec(block)?.[1] ?? name)
        : undefined;
      const paths = [...listed.matchAll(/'([^']+\.[a-z]+)'/g)].map(f =>
        folder ? `${folder}/${f[1]}` : (f[1] ?? '')
      );
      filesByExample?.set(name, paths);
    });
  }
  return filesByExample;
}

const shown = new Map<string, string>();

/** The text of a file under `site/examples`, or nothing. */
function exampleText(path: string): string {
  let text = shown.get(path);
  if (text === undefined) {
    const at = join(EXAMPLES, path);
    text = existsSync(at) ? readFileSync(at, 'utf8') : '';
    shown.set(path, text);
  }
  return text;
}

/** The names a page has in view, from its MDX source: those the source
 *  holds, and those in the files of every `<Example name>` it shows and
 *  every file a `<Source example file>` shows, each with how often. */
export function pageNames(source: string): Map<string, number> {
  const texts = [source];
  const files = exampleFiles();
  for (const m of source.matchAll(/<Example\b[^>]*\bname=['"]([^'"]+)['"]/g))
    for (const path of files.get(m[1] ?? '') ?? [])
      texts.push(exampleText(path));
  for (const m of source.matchAll(/<Source\b[^>]*>/g)) {
    const example = /\bexample=['"]([^'"]+)['"]/.exec(m[0])?.[1];
    const file = /\bfile=['"]([^'"]+)['"]/.exec(m[0])?.[1];
    if (file) texts.push(exampleText(example ? `${example}/${file}` : file));
  }
  return namesInCode(texts.join('\n'));
}
