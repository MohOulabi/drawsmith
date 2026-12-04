import ts from 'typescript';
import { docOf, exportsOf, load, written } from './api';
import {
  ENTRIES,
  firstSentence,
  type Member,
  type TypeDoc,
  type UnionMember,
} from './type-doc';

/*
 * A name of the API with its types opened out, read from the published
 * declarations with the TypeScript compiler when the site is built: a
 * function's parameters and what it returns, an object's fields with
 * whether each is optional, its default and its comment, a union's
 * members with what each means. Pages draw this, so a page cannot say a
 * type the code does not have.
 */

export {
  ENTRIES,
  firstSentence,
  type Member,
  type TypeDoc,
  type UnionMember,
} from './type-doc';

/* ---------------------------------------------------------- reading */

/** The first sentence or clause of `about` that names `value` in
 *  backticks, as what a union member means. */
function clauseNaming(about: string, value: string): string {
  const plain = value.replace(/^['"]|['"]$/g, '');
  const clauses = about
    .replace(/\s+/g, ' ')
    .split(/(?<=[.;])\s+|;\s*|:\s+(?=`)/)
    .map(c => c.trim())
    .filter(Boolean);
  const hit = clauses.find(
    c => c.includes(`\`${plain}\``) || c.includes(`\`'${plain}'\``)
  );
  return hit ?? '';
}

/** The default a declaration's `@default` tag states, which the
 *  compiler reads: the only default taken from a comment. Defaults the
 *  code itself gives (a parameter's default, a destructuring default, a
 *  fallback after `??`) are read from the source by `defaults.ts`. */
export function defaultTag(decl: ts.Declaration | undefined): string {
  if (!decl) return '';
  const tag = ts
    .getJSDocTags(decl)
    .find(
      t => t.tagName.text === 'default' || t.tagName.text === 'defaultValue'
    );
  const text = tag ? (ts.getTextOfJSDocComment(tag.comment) ?? '') : '';
  return text.trim().replace(/^`|`$/g, '');
}

/** Whether a type is declared by one of the packages, so it is part of
 *  the API and worth opening, rather than React's, the DOM's or the
 *  language's. */
function isOurs(type: ts.Type): boolean {
  const decl = (type.aliasSymbol ?? type.getSymbol())?.declarations?.[0];
  const file = decl?.getSourceFile().fileName ?? '';
  return /\/packages\/[a-z-]+\/dist\/|\/registry\/src\//.test(file);
}

/** An object field's type is opened only when it is this small, so a
 *  prop such as `theme` links to its type rather than filling the page.
 *  A function's parameters are always opened. */
const OPEN_AT_MOST = 12;

/** A type as its declaration writes it, with the numbers the bundled
 *  declarations add to names they hold twice taken off. */
function asWritten(decl: ts.Declaration | undefined): string | undefined {
  const node =
    decl &&
    (ts.isParameter(decl) ||
      ts.isPropertySignature(decl) ||
      ts.isPropertyDeclaration(decl))
      ? decl.type
      : undefined;
  if (!node) return undefined;
  return tidy(node.getText(), false);
}

/** A written type made short: no `| undefined` on an optional field, no
 *  type arguments React's element types always carry, names unnumbered. */
export function tidy(text: string, optional: boolean): string {
  let out = text
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\s+/g, ' ')
    .replace(/\{ ;? ?/g, '{ ')
    .replace(/\b([A-Z][A-Za-z]*[a-z])\d+\b/g, '$1')
    .replace(
      /ReactElement<unknown, string \| JSXElementConstructor<any>>/g,
      'ReactElement'
    )
    .replace(/MouseEvent<Element, globalThis\.MouseEvent>/g, 'MouseEvent');
  if (optional)
    out = out.replace(/ \| undefined$/, '').replace(/^\((.*)\)$/, '$1');
  return out;
}

/** The type without `undefined` and `null`, for deciding what it is. */
function solid(type: ts.Type, checker: ts.TypeChecker): ts.Type {
  return checker.getNonNullableType(type);
}

/** Whether a type is an object type, or object types joined with `&`: a
 *  union joined to an object (`(A | B) & { more }`) reaches the compiler
 *  as a union of such joins, and its fields are those every one has. */
function isObject(type: ts.Type): boolean {
  return (
    Boolean(type.flags & ts.TypeFlags.Object) ||
    (type.isIntersection() && type.types.every(isObject))
  );
}

/** The union's members, when `type` is a union of literals or of the
 *  API's object types; `about` says what literal members mean. */
function unionOf(
  type: ts.Type,
  checker: ts.TypeChecker,
  at: ts.Node,
  about: string
): UnionMember[] | undefined {
  const t = solid(type, checker);
  if (!t.isUnion()) return undefined;
  const parts = t.types.filter(p => !(p.flags & ts.TypeFlags.BooleanLiteral));
  if (parts.length < 2) return undefined;
  if (parts.every(p => p.isStringLiteral() || p.isNumberLiteral()))
    return parts.map(p => {
      const value = written(p, checker, at);
      return { value, about: clauseNaming(about, value) };
    });
  if (parts.every(p => isOurs(p) && (p.aliasSymbol ?? p.getSymbol())))
    return parts.map(p => {
      const symbol = p.aliasSymbol ?? p.getSymbol();
      const out: UnionMember = {
        value: written(p, checker, at),
        about: symbol ? firstSentence(docOf(symbol, checker)) : '',
      };
      // An object member says what it carries: its fields, one level.
      if (isObject(p) && !p.getCallSignatures().length)
        out.fields = fieldsOfType(p, checker, at, 0, out.value);
      return out;
    });
  return undefined;
}

/** The interface a property is declared in, when that is not `owner`. */
function declaredIn(p: ts.Symbol, owner: string): string | undefined {
  const parent = p.declarations?.[0]?.parent;
  if (
    parent &&
    (ts.isInterfaceDeclaration(parent) || ts.isTypeAliasDeclaration(parent))
  ) {
    const name = parent.name.text.replace(/\d+$/, '');
    return name === owner ? undefined : name;
  }
  if (parent && ts.isTypeLiteralNode(parent)) {
    const alias = parent.parent;
    if (alias && ts.isTypeAliasDeclaration(alias)) {
      const name = alias.name.text.replace(/\d+$/, '');
      return name === owner ? undefined : name;
    }
  }
  return undefined;
}

/** The parameters of a call signature, each opened `depth` levels. */
function paramsOf(
  signature: ts.Signature,
  checker: ts.TypeChecker,
  at: ts.Node,
  depth: number
): Member[] {
  const docs = new Map(
    ts
      .getJSDocTags(signature.getDeclaration())
      .filter(ts.isJSDocParameterTag)
      .map(t => [t.name.getText(), ts.getTextOfJSDocComment(t.comment) ?? ''])
  );
  return signature.getParameters().map(p => {
    const decl = p.valueDeclaration;
    const optional = Boolean(
      decl && ts.isParameter(decl) && (decl.questionToken || decl.initializer)
    );
    const type = checker.getTypeOfSymbolAtLocation(p, at);
    return member(
      p.getName(),
      type,
      optional,
      docOf(p, checker) || docs.get(p.getName()) || '',
      checker,
      at,
      depth,
      undefined,
      decl,
      true
    );
  });
}

/** A parameter or field, opened `depth` levels: an object type of the
 *  API gives its fields, a function its parameters, a union its members. */
function member(
  name: string,
  type: ts.Type,
  optional: boolean,
  about: string,
  checker: ts.TypeChecker,
  at: ts.Node,
  depth: number,
  from?: string,
  decl?: ts.Declaration,
  inCall = false
): Member {
  const out: Member = {
    name,
    type: asWritten(decl) ?? tidy(written(type, checker, at), optional),
    optional,
    about,
  };
  if (from) out.from = from;
  const union = unionOf(type, checker, at, about);
  if (union) out.union = union;
  const tagged = defaultTag(decl);
  if (tagged) out.default = tagged;
  if (depth <= 0) return out;
  const t = solid(type, checker);
  const signatures = t.getCallSignatures();
  if (signatures.length && signatures[0]) {
    out.call = {
      params: paramsOf(signatures[0], checker, at, depth - 1),
      returns: written(signatures[0].getReturnType(), checker, at),
    };
    return out;
  }
  if (
    !union &&
    isOurs(t) &&
    t.flags & ts.TypeFlags.Object &&
    (inCall || checker.getPropertiesOfType(t).length <= OPEN_AT_MOST)
  ) {
    const owner = (t.aliasSymbol ?? t.getSymbol())?.getName() ?? '';
    // An anonymous object type has no name of its own to show.
    if (!owner.startsWith('__')) out.openName = owner.replace(/\d+$/, '');
    out.open = fieldsOfType(t, checker, at, depth - 1, out.openName ?? '');
  }
  return out;
}

/** The fields of an object type, in declaration order. */
function fieldsOfType(
  type: ts.Type,
  checker: ts.TypeChecker,
  at: ts.Node,
  depth: number,
  owner: string
): Member[] {
  if (type.getCallSignatures().length) return [];
  const own: Member[] = [];
  // Fields a type takes from React or the DOM (a part's props that extend
  // a button's) are documented there: they are named by the types that
  // hold them, in one member marked `foreign`, rather than one by one.
  const foreign = new Set<string>();
  for (const p of checker.getPropertiesOfType(type)) {
    if (p.getName().startsWith('__')) continue;
    const decl = p.declarations?.[0];
    if (decl?.getSourceFile().fileName.includes('/node_modules/')) {
      foreign.add(declaredIn(p, owner) ?? 'the DOM');
      continue;
    }
    own.push(
      member(
        p.getName(),
        checker.getTypeOfSymbolAtLocation(p, at),
        (p.flags & ts.SymbolFlags.Optional) !== 0,
        docOf(p, checker),
        checker,
        at,
        depth,
        declaredIn(p, owner),
        decl
      )
    );
  }
  if (foreign.size)
    own.push({
      name: '',
      type: [...foreign].sort().join(', '),
      optional: true,
      about: '',
      foreign: true,
    });
  return own;
}

/** The symbol a name stands for in an entry: an export, or a declaration
 *  of the file that is not exported (an options type a function names). */
function find(
  path: string,
  name: string
): { symbol: ts.Symbol; exported: boolean } | undefined {
  const exported = exportsOf(path).get(name);
  if (exported) return { symbol: exported, exported: true };
  const { checker, file } = load(path);
  for (const statement of file.statements)
    if (
      (ts.isInterfaceDeclaration(statement) ||
        ts.isTypeAliasDeclaration(statement) ||
        ts.isFunctionDeclaration(statement)) &&
      statement.name?.text === name
    ) {
      const symbol = checker.getSymbolAtLocation(statement.name);
      if (symbol) return { symbol, exported: false };
    }
  return undefined;
}

/** Entries the reference reads beyond `ENTRIES`, by the name a host
 *  imports, with their declaration or source files. */
const MORE_ENTRIES = new Map<string, string>();

/** Names one more entry `describe` may read. */
export function addEntry(entry: string, path: string): void {
  if (!ENTRIES[entry]) MORE_ENTRIES.set(entry, path);
}

/** The entry that exports `name`, searched in the order of `ENTRIES`. */
export function entryOf(name: string): string | undefined {
  for (const [entry, path] of Object.entries(ENTRIES))
    if (exportsOf(path).has(name)) return entry;
  return undefined;
}

const cache = new Map<string, TypeDoc>();

/**
 * A name of the API opened out. `name` is an export (`Diagram`,
 * `RenderNode`, `DiagramProps`) or a field of one (`DiagramProps.renderNode`),
 * from `entry` or the first entry that has it. Fields and parameters are
 * opened one level, and a function's object parameters one level more,
 * so `renderNode` shows every field of `node` and `state`.
 */
export function describe(name: string, entry?: string): TypeDoc {
  const key = `${entry ?? ''}:${name}`;
  const known = cache.get(key);
  if (known) return known;
  const [head = '', field] = name.split('.');
  const from = entry ?? entryOf(head);
  if (!from) throw new Error(`no published entry exports ${head}`);
  const path = ENTRIES[from] ?? MORE_ENTRIES.get(from);
  if (!path) throw new Error(`no entry is named ${from}`);
  const found = find(path, head);
  if (!found) throw new Error(`${from} has no ${head}`);
  const { checker, file } = load(path);
  const { symbol } = found;
  const isType =
    (symbol.flags & (ts.SymbolFlags.Interface | ts.SymbolFlags.TypeAlias)) !==
    0;
  let type = isType
    ? checker.getDeclaredTypeOfSymbol(symbol)
    : checker.getTypeOfSymbolAtLocation(symbol, file);
  let about = docOf(symbol, checker);
  let shown = head;
  let fieldLine = '';
  if (field) {
    const p = checker.getPropertyOfType(type, field);
    if (!p) throw new Error(`${head} has no field ${field}`);
    // A field is written as the line that declares it in its type.
    const decl = p.declarations?.[0];
    const optional = (p.flags & ts.SymbolFlags.Optional) !== 0;
    const written =
      decl && (ts.isPropertySignature(decl) || ts.isMethodSignature(decl))
        ? tidy(decl.getText().replace(/;$/, ''), false)
        : `${field}${optional ? '?' : ''}: ${tidy(checker.typeToString(checker.getTypeOfSymbolAtLocation(p, file)), optional)}`;
    fieldLine = `${head}.${written.replace(/^\s*/, '')}`;
    type = solid(checker.getTypeOfSymbolAtLocation(p, file), checker);
    about = docOf(p, checker);
    shown = field;
  }
  const doc = describeType(
    shown,
    from,
    type,
    about,
    checker,
    file,
    isType && !field
  );
  if (fieldLine) doc.signature = fieldLine;
  cache.set(key, doc);
  return doc;
}

/** What an interface extends, as written: ` extends A, B`. */
function heritage(type: ts.Type): string {
  const decl = type.getSymbol()?.declarations?.find(ts.isInterfaceDeclaration);
  const clauses = decl?.heritageClauses?.flatMap(c => c.types) ?? [];
  if (!clauses.length) return '';
  return ` extends ${clauses.map(c => tidy(c.getText(), false)).join(', ')}`;
}

function describeType(
  name: string,
  entry: string,
  type: ts.Type,
  about: string,
  checker: ts.TypeChecker,
  at: ts.Node,
  isType: boolean
): TypeDoc {
  const doc: TypeDoc = {
    name,
    entry,
    kind: 'value',
    about,
    signature: '',
    params: [],
    fields: [],
    union: [],
  };
  const signature = type.getCallSignatures()[0];
  if (signature) {
    doc.params = paramsOf(signature, checker, at, 2);
    const returned = signature.getReturnType();
    // A promise is opened as what it resolves to.
    const settled = checker.getAwaitedType(returned) ?? returned;
    const returnText = tidy(written(returned, checker, at), false);
    const returnDoc = ts
      .getJSDocTags(signature.getDeclaration())
      .find(t => t.tagName.text === 'returns');
    doc.returns = member(
      'returns',
      settled,
      false,
      returnDoc ? (ts.getTextOfJSDocComment(returnDoc.comment) ?? '') : '',
      checker,
      at,
      /^(Promise<)?(ReactElement|ReactNode|void|boolean|string|number)/.test(
        returnText
      )
        ? 0
        : 1
    );
    const each = doc.params.map(
      p => `${p.name}${p.optional ? '?' : ''}: ${p.type}`
    );
    // A long signature is written a parameter a line, as a formatter would.
    const params =
      each.join(', ').length + name.length + returnText.length > 64
        ? `\n  ${each.join(',\n  ')}\n`
        : each.join(', ');
    const component = /^[A-Z]/.test(name) && /React|Element/.test(returnText);
    doc.kind = isType
      ? 'type'
      : component
        ? 'component'
        : /^use[A-Z]/.test(name)
          ? 'hook'
          : 'function';
    doc.signature = isType
      ? `type ${name} = (${params}) => ${returnText}`
      : `function ${name}(${params}): ${returnText}`;
    return doc;
  }
  const union = unionOf(type, checker, at, about);
  if (union) {
    doc.kind = 'type';
    doc.union = union;
    // Fields every member has, such as the state's `pending`.
    // Each is typed as every member types it, joined: a result's `status`
    // is each member's own value.
    if (type.isUnion() && !union.every(m => /^["'\d]/.test(m.value)))
      doc.fields = fieldsOfType(type, checker, at, 1, name).map(field => {
        const types = [
          ...new Set(
            type.types.flatMap(member => {
              const p = checker.getPropertyOfType(member, field.name);
              return p
                ? [
                    tidy(
                      written(
                        checker.getTypeOfSymbolAtLocation(p, at),
                        checker,
                        at
                      ),
                      field.optional
                    ),
                  ]
                : [];
            })
          ),
        ];
        return types.length > 1
          ? {
              ...field,
              type: types.join(' | '),
              union: undefined,
              open: undefined,
            }
          : field;
      });
    doc.signature = `type ${name} = ${union.map(m => m.value).join(' | ')}`;
    return doc;
  }
  if (
    type.flags & ts.TypeFlags.Object ||
    type.isIntersection() ||
    (type.isUnion() &&
      type.types.every(isObject) &&
      checker.getPropertiesOfType(type).length > 0)
  ) {
    doc.kind = isType ? 'interface' : 'value';
    doc.fields = fieldsOfType(type, checker, at, 1, name);
    const alias = type.aliasSymbol?.declarations?.find(
      ts.isTypeAliasDeclaration
    );
    doc.signature = alias
      ? `type ${name} = ${tidy(alias.type.getText(), false)}`
      : isType
        ? `interface ${name}${heritage(type)}`
        : `const ${name}: ${written(type, checker, at)}`;
    return doc;
  }
  doc.kind = isType ? 'type' : 'value';
  doc.signature = `${isType ? 'type' : 'const'} ${name}${isType ? ' =' : ':'} ${written(type, checker, at)}`;
  return doc;
}

/** Every name an entry's declarations export, in the order written. */
export function exportedNames(entry: string): string[] {
  const path = ENTRIES[entry];
  if (!path) throw new Error(`no entry is named ${entry}`);
  return [...exportsOf(path).keys()];
}
