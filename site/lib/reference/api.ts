import { join } from 'node:path';
import ts from 'typescript';

/*
 * What the published declarations say about the API, read with the
 * TypeScript compiler when the site is built: the doc comments, the
 * arguments a command takes and what a hook returns. The pages that list
 * them are made from this, so they say what the packages say.
 */

/** The repository's root, from the site's folder. */
const ROOT = join(process.cwd(), '..');

/** One field of an object type, as its declaration states it. */
export interface FieldInfo {
  name: string;
  type: string;
  optional: boolean;
  about: string;
}

/** One exported function or value, as its declaration states it. */
export interface ExportInfo {
  name: string;
  about: string;
  /** Whether its comment marks it `@internal`, not for hosts. */
  internal: boolean;
  /** The parameters, written as the declaration writes them. */
  params: string;
  /** What it returns, by its type's name. */
  returns: string;
  /** The fields of what it returns, when that is an object type. */
  fields: FieldInfo[];
}

/** A built-in command, with the arguments it takes. */
export interface CommandInfo {
  name: string;
  about: string;
  /** The arguments' type, by name. */
  argsType: string;
  args: FieldInfo[];
}

const programs = new Map<
  string,
  { checker: ts.TypeChecker; file: ts.SourceFile }
>();

/** The program over one declaration file of a built package. */
function load(path: string) {
  const full = join(ROOT, path);
  const known = programs.get(full);
  if (known) return known;
  const program = ts.createProgram([full], {
    target: ts.ScriptTarget.ES2022,
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    skipLibCheck: true,
    strict: true,
    noEmit: true,
    jsx: ts.JsxEmit.ReactJSX,
    // The registry's files reach each other as a host's copies do.
    baseUrl: ROOT,
    paths: { '@/*': ['registry/src/*'] },
  });
  const file = program.getSourceFile(full);
  if (!file) throw new Error(`${path} could not be read`);
  const made = { checker: program.getTypeChecker(), file };
  programs.set(full, made);
  return made;
}

/** A type as written, without the numbers the bundled declarations add
 *  to names they hold twice (`Rect5` is `Rect`). */
function written(type: ts.Type, checker: ts.TypeChecker, at: ts.Node): string {
  return checker
    .typeToString(
      type,
      at,
      ts.TypeFormatFlags.NoTruncation |
        ts.TypeFormatFlags.UseAliasDefinedOutsideCurrentScope
    )
    .replace(/import\("[^"]*"\)\./g, '')
    .replace(/\b([A-Z][A-Za-z]*[a-z])\d+\b/g, '$1');
}

function docOf(symbol: ts.Symbol, checker: ts.TypeChecker): string {
  return ts.displayPartsToString(symbol.getDocumentationComment(checker));
}

function internalOf(symbol: ts.Symbol): boolean {
  return symbol.getJsDocTags().some(t => t.name === 'internal');
}

/** The exported symbols of a declaration file, by name, aliases followed. */
function exportsOf(path: string): Map<string, ts.Symbol> {
  const { checker, file } = load(path);
  const module = checker.getSymbolAtLocation(file);
  const out = new Map<string, ts.Symbol>();
  if (!module) return out;
  for (const symbol of checker.getExportsOfModule(module)) {
    const real =
      symbol.flags & ts.SymbolFlags.Alias
        ? checker.getAliasedSymbol(symbol)
        : symbol;
    out.set(symbol.getName(), real);
  }
  return out;
}

function fieldsOf(
  type: ts.Type,
  checker: ts.TypeChecker,
  at: ts.Node
): FieldInfo[] {
  if (!(type.flags & ts.TypeFlags.Object) && !type.isIntersection()) return [];
  const callable = type.getCallSignatures().length > 0;
  if (callable) return [];
  return checker.getPropertiesOfType(type).map(p => ({
    name: p.getName(),
    type: written(checker.getTypeOfSymbolAtLocation(p, at), checker, at),
    optional: (p.flags & ts.SymbolFlags.Optional) !== 0,
    about: docOf(p, checker),
  }));
}

/** Every exported function of a built entry whose name passes `pick`, with
 *  its comment, its parameters and what it returns. */
export function readFunctions(
  path: string,
  pick: (name: string) => boolean
): ExportInfo[] {
  const { checker, file } = load(path);
  const out: ExportInfo[] = [];
  for (const [name, symbol] of exportsOf(path)) {
    if (!pick(name)) continue;
    const type = checker.getTypeOfSymbolAtLocation(symbol, file);
    const signature = type.getCallSignatures()[0];
    if (!signature) continue;
    const returned = signature.getReturnType();
    out.push({
      name,
      about: docOf(symbol, checker),
      internal: internalOf(symbol),
      params: signature
        .getParameters()
        .map(p => {
          const decl = p.valueDeclaration;
          const optional =
            decl &&
            ts.isParameter(decl) &&
            (decl.questionToken || decl.initializer);
          return `${p.getName()}${optional ? '?' : ''}: ${written(
            checker.getTypeOfSymbolAtLocation(p, file),
            checker,
            file
          )}`;
        })
        .join(', '),
      returns: written(returned, checker, file),
      fields: fieldsOf(returned, checker, file),
    });
  }
  return out.sort((a, b) => a.name.localeCompare(b.name));
}

/** The built-in commands named, each with its comment and the fields of
 *  its arguments, read from `@drawsmith/core/edit`'s declarations. */
export function readCommands(names: readonly string[]): CommandInfo[] {
  const path = 'packages/core/dist/edit.d.ts';
  const { checker, file } = load(path);
  const all = exportsOf(path);
  return names.map(name => {
    const symbol = all.get(name);
    if (!symbol) return { name, about: '', argsType: '', args: [] };
    const type = checker.getTypeOfSymbolAtLocation(symbol, file);
    const argsType = type.aliasTypeArguments?.[0];
    return {
      name,
      about: docOf(symbol, checker),
      argsType: argsType ? written(argsType, checker, file) : '',
      args: argsType ? fieldsOf(argsType, checker, file) : [],
    };
  });
}

/** The functions a built entry declares whose names pass `pick` but which
 *  its types do not export: there for the package's own entries, and not
 *  for hosts. */
export function readUnexported(
  path: string,
  pick: (name: string) => boolean
): string[] {
  const { file } = load(path);
  const exported = exportsOf(path);
  const out: string[] = [];
  for (const statement of file.statements)
    if (ts.isFunctionDeclaration(statement) && statement.name) {
      const name = statement.name.text;
      if (pick(name) && !exported.has(name)) out.push(name);
    }
  return [...new Set(out)].sort();
}

/** The fields of an interface a built entry declares, exported or not,
 *  with their comments. */
export function readInterface(path: string, name: string): FieldInfo[] {
  const { checker, file } = load(path);
  for (const statement of file.statements)
    if (
      (ts.isInterfaceDeclaration(statement) ||
        ts.isTypeAliasDeclaration(statement)) &&
      statement.name.text === name
    )
      return fieldsOf(checker.getTypeAtLocation(statement), checker, file).sort(
        (a, b) => a.name.localeCompare(b.name)
      );
  throw new Error(`${path} declares no interface ${name}`);
}
