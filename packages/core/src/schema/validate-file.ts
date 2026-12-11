/**
 * Strict checking of a file of pages: the envelope by hand, each page's
 * document by `validateDoc`.
 */
import { FILE_LIMITS, PAGE_ID_RE } from '../file/limits';
import type { DiagramFile } from '../file/types';
import { LIMITS } from '../model/constants';
import { formatPath, type Issue, MAX_ISSUES } from './issues';
import { checkMeta } from './meta';
import { validateDoc } from './validate';

/** The result of `validateFile`. */
export type ValidateFileResult =
  | { ok: true; file: DiagramFile }
  | { ok: false; issues: Issue[] };

const FILE_KEYS: ReadonlySet<string> = new Set([
  '$schema',
  'version',
  'pages',
  'meta',
]);
const PAGE_KEYS: ReadonlySet<string> = new Set(['id', 'name', 'doc']);

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value))
    return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function describeType(value: unknown): string {
  if (value === null) return 'null';
  if (Array.isArray(value)) return 'an array';
  return typeof value === 'object' ? 'an object' : `a ${typeof value}`;
}

/**
 * Checks that `input` is a valid version 1 file, strictly: the envelope's
 * keys and values, every page's id, name and document (each document by
 * `validateDoc`, its issues' paths under `pages[i].doc`), and that no two
 * pages share an id.
 *
 * Returns the input itself, typed, when it is valid (it is not copied), or
 * the issues found, in the order of the file. Never throws. Tolerant
 * input goes through `coerceFile` in `@drawsmith/core/file`.
 */
export function validateFile(input: unknown): ValidateFileResult {
  let issues: Issue[];
  try {
    issues = check(input);
  } catch (error) {
    return {
      ok: false,
      issues: [
        {
          path: '',
          code: 'invalid-input',
          message: `The input could not be read: ${error instanceof Error ? error.message : String(error)}.`,
        },
      ],
    };
  }
  if (issues.length === 0) return { ok: true, file: input as DiagramFile };
  if (issues.length > MAX_ISSUES) {
    const more = issues.length - MAX_ISSUES;
    issues = issues.slice(0, MAX_ISSUES);
    issues.push({
      path: '',
      code: 'too-many-issues',
      message: `${more} more issue${more === 1 ? '' : 's'} not shown.`,
    });
  }
  return { ok: false, issues };
}

function check(input: unknown): Issue[] {
  const issues: Issue[] = [];
  const add = (path: PropertyKey[], code: Issue['code'], message: string) =>
    issues.push({ path: formatPath(path), code, message });
  if (!isPlainObject(input)) {
    add(
      [],
      'invalid-type',
      `Expected a file object, got ${describeType(input)}.`
    );
    return issues;
  }
  for (const key of Object.keys(input))
    if (key === '__proto__')
      add([key], 'forbidden-key', 'The key "__proto__" is not allowed.');
    else if (!FILE_KEYS.has(key))
      add([key], 'unknown-key', `"${key}" is not a field of a file.`);
  const schema = input.$schema;
  if (schema !== undefined) {
    if (typeof schema !== 'string')
      add(
        ['$schema'],
        'invalid-type',
        `Expected a string, got ${describeType(schema)}.`
      );
    else if (schema.length > LIMITS.linkLength)
      add(['$schema'], 'too-big', `At most ${LIMITS.linkLength} characters.`);
  }
  if (!Object.hasOwn(input, 'version'))
    add(['version'], 'required', 'A file needs `version: 1`.');
  else if (input.version !== 1)
    add(['version'], 'unsupported-version', 'Only version 1 is read.');
  if (input.meta !== undefined)
    for (const p of checkMeta(input.meta))
      issues.push({
        path: formatPath(['meta', ...p.path]),
        code: p.code,
        message: p.message,
      });

  const pages = input.pages;
  if (pages === undefined) {
    add(['pages'], 'required', 'A file needs a list of pages.');
    return issues;
  }
  if (!Array.isArray(pages)) {
    add(
      ['pages'],
      'invalid-type',
      `Expected an array, got ${describeType(pages)}.`
    );
    return issues;
  }
  if (pages.length < 1)
    add(['pages'], 'too-small', 'A file holds at least one page.');
  if (pages.length > FILE_LIMITS.pages)
    add(
      ['pages'],
      'too-big',
      `A file holds at most ${FILE_LIMITS.pages} pages.`
    );
  const seen = new Set<string>();
  pages.forEach((page: unknown, i) => {
    const at = (...rest: PropertyKey[]) => ['pages', i, ...rest];
    if (!isPlainObject(page)) {
      add(at(), 'invalid-type', `Expected a page, got ${describeType(page)}.`);
      return;
    }
    for (const key of Object.keys(page))
      if (key === '__proto__')
        add(at(key), 'forbidden-key', 'The key "__proto__" is not allowed.');
      else if (!PAGE_KEYS.has(key))
        add(at(key), 'unknown-key', `"${key}" is not a field of a page.`);
    const id = page.id;
    if (id === undefined) add(at('id'), 'required', 'A page needs an id.');
    else if (typeof id !== 'string')
      add(
        at('id'),
        'invalid-type',
        `Expected a string, got ${describeType(id)}.`
      );
    else if (!PAGE_ID_RE.test(id))
      add(
        at('id'),
        'invalid-value',
        'A page id is 1 to 64 letters, digits, ".", "_", ":" or "-".'
      );
    else if (seen.has(id))
      add(at('id'), 'duplicate-id', `Another page has the id "${id}".`);
    else seen.add(id);
    const name = page.name;
    if (name !== undefined) {
      if (typeof name !== 'string')
        add(
          at('name'),
          'invalid-type',
          `Expected a string, got ${describeType(name)}.`
        );
      else if (name.length > FILE_LIMITS.pageName)
        add(
          at('name'),
          'too-big',
          `At most ${FILE_LIMITS.pageName} characters.`
        );
    }
    if (!Object.hasOwn(page, 'doc')) {
      add(at('doc'), 'required', 'A page needs a document.');
      return;
    }
    const doc = validateDoc(page.doc);
    if (!doc.ok)
      for (const issue of doc.issues)
        issues.push({
          ...issue,
          path:
            issue.path === ''
              ? formatPath(at('doc'))
              : `${formatPath(at('doc'))}${issue.path.startsWith('[') ? '' : '.'}${issue.path}`,
        });
  });
  return issues;
}
