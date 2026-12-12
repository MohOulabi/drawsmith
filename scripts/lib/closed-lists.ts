/* Finds the closed lists in the published entries' types: every union of
   two or more string or number literals, every exported tuple of literals
   written `as const`, and the property that tells the members of a union
   of objects apart, that a host can reach from an entry it may import. COMPATIBILITY.md promises what may become of each one, and its
   test holds the two to the same names.

   A list is named by its type alias or constant when it has one, and
   otherwise by where it is written: `Owner.member` for a property, or
   `function(param)` for a parameter. Names tagged `@internal`, entries
   under an `internal/` export and the command line's `bin` are left out,
   since nothing about them is promised. */
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import ts from 'typescript';

const ROOT = join(import.meta.dirname, '..', '..');
const PACKAGES = join(ROOT, 'packages');
/* The type checker names files with forward slashes on every platform. */
const PACKAGES_SEEN = PACKAGES.split(sep).join('/');

/* Built entries that are not published for hosts to import: the readers
   Mermaid loads on demand (`./internal/mermaid/read/*`), the layouts and
   the layout keeper layout loads on demand (`./internal/layout/*`), the
   merge of text that arrives (`./internal/stream`), the content layer
   (`./internal/content`), the command line's executable and ELK's
   worker. */
const NOT_PROMISED = [
  'core/src/mermaid/read/',
  'core/src/layout/arranged.ts',
  'core/src/layout/layered.ts',
  'core/src/layout/sequence/index.ts',
  'core/src/layout/radial/index.ts',
  'core/src/layout/tree/index.ts',
  'core/src/layout/elk-worker.ts',
  'core/src/stream/',
  'react/src/content.ts',
  'cli/src/bin.ts',
];

/** One closed list: its name, the file it is written in, and its values. */
export interface ClosedList {
  name: string;
  file: string;
  values: string[];
}

/** The source file of every entry a host may import, read from each
 *  package's bunup configuration. */
export function publishedEntries(): string[] {
  const files: string[] = [];
  for (const dir of readdirSync(PACKAGES)) {
    const config = readFileSync(join(PACKAGES, dir, 'bunup.config.ts'), 'utf8');
    for (const entry of config.matchAll(/entry:\s*(\[[^\]]*\]|'[^']*')/g)) {
      for (const file of (entry[1] ?? '').matchAll(/'(src\/[^']+)'/g)) {
        const path = `${dir}/${file[1]}`;
        if (!NOT_PROMISED.some(skip => path.startsWith(skip))) {
          files.push(join(PACKAGES, path));
        }
      }
    }
  }
  return [...new Set(files)].sort();
}

function isInternal(symbol: ts.Symbol): boolean {
  return symbol.getJsDocTags().some(tag => tag.name === 'internal');
}

function ours(node: ts.Node): boolean {
  const file = node.getSourceFile().fileName;
  return file.startsWith(PACKAGES_SEEN) && !file.includes('/node_modules/');
}

/** The literal values of a union of two or more string or number
 *  literals, `undefined` and `null` aside; nothing for any other type. */
function literals(type: ts.Type): string[] | undefined {
  if (!type.isUnion()) return undefined;
  const values: string[] = [];
  for (const member of type.types) {
    if (member.flags & (ts.TypeFlags.Undefined | ts.TypeFlags.Null)) continue;
    if (member.isStringLiteral()) values.push(member.value);
    else if (member.isNumberLiteral()) values.push(String(member.value));
    else return undefined;
  }
  return values.length >= 2 ? values.sort() : undefined;
}

/** The values of a readonly tuple of literals (`[...] as const`). */
function tupleLiterals(
  checker: ts.TypeChecker,
  type: ts.Type
): string[] | undefined {
  if (!checker.isTupleType(type)) return undefined;
  const args = checker.getTypeArguments(type as ts.TypeReference);
  const values: string[] = [];
  for (const arg of args) {
    if (arg.isStringLiteral()) values.push(arg.value);
    else if (arg.isNumberLiteral()) values.push(String(arg.value));
    else return undefined;
  }
  return values.length >= 2 ? values : undefined;
}

/** Every closed list reachable from the published entries' exports. */
export function findClosedLists(): ClosedList[] {
  const entries = publishedEntries();
  const config = ts.getParsedCommandLineOfConfigFile(
    join(ROOT, 'tsconfig.base.json'),
    { noEmit: true, composite: false, declaration: false },
    { ...ts.sys, onUnRecoverableConfigFileDiagnostic: () => {} }
  );
  const program = ts.createProgram(entries, {
    ...config?.options,
    noEmit: true,
    composite: false,
    declaration: false,
    emitDeclarationOnly: false,
    isolatedDeclarations: false,
    types: [],
    skipLibCheck: true,
  });
  const checker = program.getTypeChecker();
  const found = new Map<string, ClosedList>();
  const seen = new Set<ts.Type>();

  function record(name: string, node: ts.Node, values: string[]): void {
    if (found.has(name) || !ours(node)) return;
    found.set(name, {
      name,
      file: relative(ROOT, node.getSourceFile().fileName).split(sep).join('/'),
      values,
    });
  }

  /** Records a type that is a closed list, or walks into it. */
  function visitType(type: ts.Type, place: string, at: ts.Node): void {
    const values = literals(type);
    if (values) {
      const alias = type.aliasSymbol ?? writtenAlias(at);
      const declaration = alias?.declarations?.[0];
      /* A list named by an alias of ours is promised by that name; one
       written in place, or named by an alias that is not promised, by the
       place that shows it. */
      if (alias && declaration && ours(declaration) && !isInternal(alias)) {
        record(alias.name, declaration, values);
      } else if (!alias || !declaration || ours(declaration)) {
        record(place, at, values);
      }
      return;
    }
    if (type.isUnion() || type.isIntersection()) {
      const alias = type.aliasSymbol;
      const named =
        alias?.declarations?.[0] && ours(alias.declarations[0])
          ? alias.name
          : place;
      if (type.isUnion())
        visitTags(type, named, alias?.declarations?.[0] ?? at);
      for (const member of type.types) visitType(member, named, at);
      return;
    }
    if (seen.has(type)) return;
    seen.add(type);
    if (checker.isArrayType(type) || checker.isTupleType(type)) {
      for (const arg of checker.getTypeArguments(type as ts.TypeReference)) {
        visitType(arg, place, at);
      }
      return;
    }
    const symbol = type.aliasSymbol ?? type.getSymbol();
    const declaration = symbol?.declarations?.[0];
    if (!symbol || !declaration || !ours(declaration)) return;
    if (isInternal(symbol)) return;
    /* Interfaces, classes and aliases name what is inside them; anything
       else (an object written in place, a method, a function) is named by
       where it was reached. */
    const owner =
      type.aliasSymbol?.name ??
      (symbol.flags &
      (ts.SymbolFlags.Interface | ts.SymbolFlags.Class | ts.SymbolFlags.Enum)
        ? symbol.name
        : place);
    for (const property of checker.getPropertiesOfType(type)) {
      const decl = property.declarations?.[0];
      if (!decl || !ours(decl) || isInternal(property)) continue;
      visitType(
        checker.getTypeOfSymbolAtLocation(property, decl),
        `${owner}.${property.name}`,
        decl
      );
    }
    for (const signature of [
      ...type.getCallSignatures(),
      ...type.getConstructSignatures(),
    ]) {
      visitSignature(signature, owner);
    }
  }

  /** The alias a property or parameter is written with, for a type that
   *  lost it: `head?: ArrowHead` reads as `ArrowHead | undefined`, which
   *  has no alias of its own. */
  function writtenAlias(at: ts.Node): ts.Symbol | undefined {
    let node = (at as { type?: ts.TypeNode }).type;
    if (node && ts.isUnionTypeNode(node)) {
      const named = node.types.filter(
        t =>
          t.kind !== ts.SyntaxKind.UndefinedKeyword &&
          !(
            ts.isLiteralTypeNode(t) &&
            t.literal.kind === ts.SyntaxKind.NullKeyword
          )
      );
      node = named.length === 1 ? named[0] : undefined;
    }
    if (!node || !ts.isTypeReferenceNode(node)) return undefined;
    let symbol = checker.getSymbolAtLocation(node.typeName);
    if (symbol && symbol.flags & ts.SymbolFlags.Alias)
      symbol = checker.getAliasedSymbol(symbol);
    return symbol && symbol.flags & ts.SymbolFlags.TypeAlias
      ? symbol
      : undefined;
  }

  /** A union of objects told apart by one property whose type is a single
   *  literal in every member (`{ type: 'node' } | { type: 'edge' }`): the
   *  values of that property are a closed list too. */
  function visitTags(union: ts.UnionType, place: string, at: ts.Node): void {
    const members = union.types.filter(
      member => !(member.flags & (ts.TypeFlags.Undefined | ts.TypeFlags.Null))
    );
    if (members.length < 2) return;
    if (!members.every(member => member.flags & ts.TypeFlags.Object)) return;
    const [first] = members;
    if (!first) return;
    for (const property of checker.getPropertiesOfType(first)) {
      const values = new Set<string>();
      let tag = true;
      for (const member of members) {
        const own = checker.getPropertyOfType(member, property.name);
        const decl = own?.declarations?.[0];
        const value =
          own && decl && checker.getTypeOfSymbolAtLocation(own, decl);
        if (value?.isStringLiteral()) values.add(value.value);
        else {
          tag = false;
          break;
        }
      }
      if (tag && values.size >= 2) {
        record(`${place}.${property.name}`, at, [...values].sort());
      }
    }
  }

  function visitSignature(signature: ts.Signature, owner: string): void {
    for (const parameter of signature.getParameters()) {
      const decl = parameter.declarations?.[0];
      if (!decl) continue;
      visitType(
        checker.getTypeOfSymbolAtLocation(parameter, decl),
        `${owner}(${parameter.name})`,
        decl
      );
    }
    const returned = signature.getReturnType();
    const declaration = signature.getDeclaration();
    if (declaration) visitType(returned, `${owner}()`, declaration);
  }

  for (const entry of entries) {
    const source = program.getSourceFile(entry);
    const module = source && checker.getSymbolAtLocation(source);
    if (!module) continue;
    for (const exported of checker.getExportsOfModule(module)) {
      const symbol =
        exported.flags & ts.SymbolFlags.Alias
          ? checker.getAliasedSymbol(exported)
          : exported;
      const declaration = symbol.declarations?.[0];
      if (!declaration || !ours(declaration)) continue;
      if (isInternal(symbol) || isInternal(exported)) continue;
      if (symbol.flags & ts.SymbolFlags.TypeAlias) {
        visitType(
          checker.getDeclaredTypeOfSymbol(symbol),
          symbol.name,
          declaration
        );
      } else if (
        symbol.flags &
        (ts.SymbolFlags.Interface | ts.SymbolFlags.Class)
      ) {
        visitType(
          checker.getDeclaredTypeOfSymbol(symbol),
          symbol.name,
          declaration
        );
      }
      if (symbol.flags & (ts.SymbolFlags.Variable | ts.SymbolFlags.Function)) {
        const type = checker.getTypeOfSymbolAtLocation(symbol, declaration);
        const tuple = tupleLiterals(checker, type);
        if (tuple) record(symbol.name, declaration, tuple);
        else visitType(type, symbol.name, declaration);
      }
    }
  }
  /* An optional property's type is its list with `undefined`, which loses
     the list's name; a place whose values are exactly a named list's is
     that list, reached from somewhere else. A name is a constant or an
     alias, and has no `.` or `(`. */
  const named = new Set(
    [...found.values()]
      .filter(list => !/[.(]/.test(list.name))
      .map(list => list.values.toSorted().join('\n'))
  );
  return [...found.values()]
    .filter(
      list =>
        !/[.(]/.test(list.name) || !named.has(list.values.toSorted().join('\n'))
    )
    .sort((a, b) => a.name.localeCompare(b.name));
}
