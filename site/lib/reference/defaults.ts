import { readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import ts from 'typescript';
import type { DefaultSource } from './model';

/*
 * The defaults a function or component gives its parameters and their
 * fields, read from the packages' source with the TypeScript compiler.
 * Only what the code itself states counts: a parameter's own default
 * (`format = 'auto'`), a destructuring default (`const { mode =
 * 'embedded' } = props`), and a fallback after `??` on a field of the
 * parameter (`options.colors ?? 'system'`). A function the parameter is
 * handed to whole is read the same way, two calls deep, so a component
 * that passes its props on to a hook gets the hook's defaults. A value
 * written two different ways is left out. Prose in a comment is never
 * read.
 */

/** The repository's root, from the site's folder. */
const ROOT = join(process.cwd(), '..');

let program: { program: ts.Program; checker: ts.TypeChecker } | undefined;

/** The source program over the given entry files, with the repository's
 *  own paths so one entry reaches another as the packages do. */
function sourceProgram(roots: readonly string[]) {
  if (program) return program;
  const config = ts.getParsedCommandLineOfConfigFile(
    join(ROOT, 'tsconfig.base.json'),
    { noEmit: true, composite: false, declaration: false },
    { ...ts.sys, onUnRecoverableConfigFileDiagnostic: () => {} }
  );
  const made = ts.createProgram(
    roots.map(r => join(ROOT, r)),
    {
      ...config?.options,
      noEmit: true,
      composite: false,
      declaration: false,
      emitDeclarationOnly: false,
      isolatedDeclarations: false,
      types: [],
      skipLibCheck: true,
      noResolve: false,
      paths: {
        ...config?.options.paths,
        '@/*': ['./registry/src/*'],
      },
      baseUrl: ROOT,
    }
  );
  program = { program: made, checker: made.getTypeChecker() };
  return program;
}

let paths: Record<string, string[]> | undefined;

/** The source file of each entry, from `tsconfig.base.json`'s paths. */
export function sourceOfEntry(entry: string): string | undefined {
  paths ??= (
    ts.readConfigFile(join(ROOT, 'tsconfig.base.json'), ts.sys.readFile)
      .config as { compilerOptions: { paths: Record<string, string[]> } }
  ).compilerOptions.paths;
  const exact = paths[entry]?.[0];
  if (exact) return exact.replace(/^\.\//, '');
  // The faces are one module each under a pattern.
  const faces = /^@drawsmith\/core\/text\/faces\/(.+)$/.exec(entry);
  if (faces) return `packages/core/src/text/faces/${faces[1]}.ts`;
  const main = /^@drawsmith\/([a-z-]+)$/.exec(entry);
  if (main) return `packages/${main[1]}/src/index.ts`;
  const editor = /^@\/(components\/.+)$/.exec(entry);
  if (editor) {
    for (const ending of ['.tsx', '.ts'])
      try {
        readFileSync(join(ROOT, 'registry/src', `${editor[1]}${ending}`));
        return `registry/src/${editor[1]}${ending}`;
      } catch {}
  }
  return undefined;
}

/** A value the code may state as a default: a literal, or a constant
 *  named in capitals. */
function statedValue(node: ts.Expression): string | undefined {
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node))
    return `'${node.text}'`;
  if (ts.isNumericLiteral(node)) return node.text;
  if (
    ts.isPrefixUnaryExpression(node) &&
    node.operator === ts.SyntaxKind.MinusToken &&
    ts.isNumericLiteral(node.operand)
  )
    return `-${node.operand.text}`;
  if (node.kind === ts.SyntaxKind.TrueKeyword) return 'true';
  if (node.kind === ts.SyntaxKind.FalseKeyword) return 'false';
  if (node.kind === ts.SyntaxKind.NullKeyword) return 'null';
  if (ts.isIdentifier(node) && /^[A-Z][A-Z0-9_]+$/.test(node.text))
    return node.text;
  if (
    ts.isPropertyAccessExpression(node) &&
    ts.isIdentifier(node.expression) &&
    /^[A-Z][A-Z0-9_]+$/.test(node.expression.text)
  )
    return node.getText();
  return undefined;
}

type Found = Map<string, DefaultSource | null>;

/** Notes a default for `path`, or marks it written two ways. */
function note(
  found: Found,
  path: string,
  value: string,
  at: ts.Node,
  how: DefaultSource['how']
): void {
  const file = at.getSourceFile();
  const source: DefaultSource = {
    value,
    file: relative(ROOT, file.fileName),
    line: file.getLineAndCharacterOfPosition(at.getStart()).line + 1,
    how,
  };
  const known = found.get(path);
  if (known === undefined) found.set(path, source);
  else if (known && known.value !== value) found.set(path, null);
}

/** The function a declaration is, when it is one with a body. */
function functionOf(
  decl: ts.Declaration | undefined
): ts.SignatureDeclaration | undefined {
  if (!decl) return undefined;
  if (
    (ts.isFunctionDeclaration(decl) || ts.isMethodDeclaration(decl)) &&
    decl.body
  )
    return decl;
  if (ts.isVariableDeclaration(decl) && decl.initializer) {
    let init: ts.Expression = decl.initializer;
    // `forwardRef(function X(...) {})`, `memo(...)`: the function inside.
    while (ts.isCallExpression(init) && init.arguments[0])
      init = init.arguments[0];
    if (ts.isArrowFunction(init) || ts.isFunctionExpression(init)) return init;
  }
  return undefined;
}

/** The names of a binding pattern's elements with defaults, under
 *  `prefix`. */
function fromPattern(
  pattern: ts.ObjectBindingPattern,
  prefix: string,
  found: Found
): void {
  for (const element of pattern.elements) {
    if (element.dotDotDotToken) continue;
    const key =
      element.propertyName && ts.isIdentifier(element.propertyName)
        ? element.propertyName.text
        : ts.isIdentifier(element.name)
          ? element.name.text
          : undefined;
    if (!key || !element.initializer) continue;
    const value = statedValue(element.initializer);
    if (value) note(found, `${prefix}.${key}`, value, element, 'destructuring');
  }
}

/** Reads one function: its parameters' own defaults, destructuring and
 *  fallbacks on their fields, and the functions each is passed to. */
function readFunction(
  fn: ts.SignatureDeclaration,
  names: (string | undefined)[],
  found: Found,
  checker: ts.TypeChecker,
  depth: number,
  seen: Set<ts.Node>
): void {
  if (seen.has(fn)) return;
  seen.add(fn);
  const locals = new Map<string, string>();
  fn.parameters.forEach((param, i) => {
    const shown = names[i];
    if (!shown) return;
    if (ts.isIdentifier(param.name)) {
      locals.set(param.name.text, shown);
      if (param.initializer) {
        const value = statedValue(param.initializer);
        if (value) note(found, shown, value, param, 'parameter');
      }
    } else if (ts.isObjectBindingPattern(param.name))
      fromPattern(param.name, shown, found);
  });
  if (!locals.size || !('body' in fn) || !fn.body) return;
  const visit = (node: ts.Node): void => {
    // `const { a = 1 } = options`
    if (
      ts.isVariableDeclaration(node) &&
      ts.isObjectBindingPattern(node.name) &&
      node.initializer &&
      ts.isIdentifier(node.initializer)
    ) {
      const shown = locals.get(node.initializer.text);
      if (shown) fromPattern(node.name, shown, found);
    }
    // `options.colors ?? 'system'`
    if (
      ts.isBinaryExpression(node) &&
      node.operatorToken.kind === ts.SyntaxKind.QuestionQuestionToken
    ) {
      const left = node.left;
      if (
        (ts.isPropertyAccessExpression(left) ||
          ts.isPropertyAccessChain(left)) &&
        ts.isIdentifier(left.expression)
      ) {
        const shown = locals.get(left.expression.text);
        const value = statedValue(node.right);
        if (shown && value)
          note(found, `${shown}.${left.name.text}`, value, node, 'fallback');
      }
    }
    // A parameter handed whole to another function of the packages.
    if (ts.isCallExpression(node) && depth > 0) {
      const passed = node.arguments.map(a =>
        ts.isIdentifier(a) ? locals.get(a.text) : undefined
      );
      if (passed.some(Boolean)) {
        let symbol = checker.getSymbolAtLocation(node.expression);
        if (symbol && symbol.flags & ts.SymbolFlags.Alias)
          symbol = checker.getAliasedSymbol(symbol);
        const callee = functionOf(symbol?.declarations?.[0]);
        const file = callee?.getSourceFile().fileName ?? '';
        if (
          callee &&
          !file.includes('/node_modules/') &&
          (file.includes('/packages/') || file.includes('/registry/'))
        )
          readFunction(callee, passed, found, checker, depth - 1, seen);
      }
    }
    ts.forEachChild(node, visit);
  };
  ts.forEachChild(fn.body, visit);
}

/**
 * The defaults the code gives each exported function of `entry`, by its
 * name, then by the parameter's place and the field's name (`#1.colors`
 * for the second parameter's `colors`).
 * `roots` are the source files of every entry, read as one program.
 */
export function readDefaults(
  roots: readonly string[],
  entry: string,
  names: readonly string[]
): Map<string, Record<string, DefaultSource>> {
  const out = new Map<string, Record<string, DefaultSource>>();
  const path = sourceOfEntry(entry);
  if (!path) return out;
  const { program: made, checker } = sourceProgram(roots);
  const file = made.getSourceFile(join(ROOT, path));
  const module = file && checker.getSymbolAtLocation(file);
  if (!module) return out;
  const exports = new Map(
    checker.getExportsOfModule(module).map(s => [s.getName(), s])
  );
  for (const name of names) {
    let symbol = exports.get(name);
    if (!symbol) continue;
    if (symbol.flags & ts.SymbolFlags.Alias)
      symbol = checker.getAliasedSymbol(symbol);
    const fn = functionOf(symbol.declarations?.[0]);
    if (!fn) continue;
    const found: Found = new Map();
    readFunction(
      fn,
      fn.parameters.map((_, i) => `#${i}`),
      found,
      checker,
      2,
      new Set()
    );
    const kept = Object.fromEntries(
      [...found].filter((e): e is [string, DefaultSource] => e[1] !== null)
    );
    if (Object.keys(kept).length) out.set(name, kept);
  }
  return out;
}

/** Whether the line a default was read from still states it: the check
 *  that a page's defaults match the code. */
export function defaultStillWritten(source: DefaultSource): boolean {
  const lines = readFileSync(join(ROOT, source.file), 'utf8').split('\n');
  const text = lines.slice(source.line - 1, source.line + 1).join('\n');
  const plain = source.value.replace(/^'|'$/g, '');
  return text.includes(plain);
}
