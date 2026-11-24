import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { join, relative } from 'node:path';
import type { BunupPlugin } from 'bunup';

/* bunup writes no declaration files for an entry that exports nothing, which
   leaves the exports map pointing at files that do not exist. A package calls
   this from onSuccess while its entry is still empty; delete the call once
   the package exports its first type or value. */
export function declareEmptyEntry(): void {
  for (const file of ['index.d.ts', 'index.d.cts']) {
    const path = join(process.cwd(), 'dist', file);
    if (!existsSync(path)) writeFileSync(path, 'export {};\n');
  }
}

/* Empties the output folder before a build writes anything. bunup's own
   `clean` (bunup 0.16.32) starts removing the folder and does not wait for
   it: the removal runs alongside the build, so when the folder already holds
   files it deletes outputs the build has just written. The build then fails
   reading them back for its size report (ENOENT), or, when the removal ends
   last, succeeds with files missing or an empty folder. bunup waits for a
   plugin's onBuildStart before it builds, so each package turns `clean` off
   in its first build and adds this plugin there instead. */
export const cleanDist: BunupPlugin = {
  name: 'clean-dist',
  hooks: {
    onBuildStart: async ({ options }) => {
      const root = process.cwd();
      const out = join(root, options.outDir);
      const inside = relative(root, out);
      if (!inside || inside.startsWith('..'))
        throw new Error(`Refusing to empty ${out}: not inside ${root}`);
      await rm(out, { recursive: true, force: true });
    },
  },
};

/* Leaves out of an entry's declaration files every name whose declaration
   carries an `@internal` tag. Such a name is exported only so that another
   entry of the package can reach it by the package's name, and is no part
   of what a host may use; its declaration stays in the file, unexported,
   for the types that refer to it. The JavaScript still exports it. */
export const stripInternal: BunupPlugin = {
  name: 'strip-internal',
  hooks: {
    onBuildDone: async ({ files }) => {
      const ts = (await import('typescript')).default;
      for (const file of files) {
        if (!file.dts || file.kind !== 'entry-point') continue;
        const text = readFileSync(file.fullPath, 'utf8');
        const out = withoutInternal(ts, text);
        if (out !== text) writeFileSync(file.fullPath, out);
      }
    },
  },
};

/* Keeps `export type * from` a package as it was written. bunup writes it
   into the declaration files as `export * from`, which would also declare
   the other package's values as this entry's, values its JavaScript does
   not export: a host's import of one would type-check and then fail when
   it runs. With the word back, such an import is refused by the compiler,
   which says the name is exported as a type only. */
export function typeStarsOnly(from: string): BunupPlugin {
  const star = `export * from "${from}";`;
  return {
    name: 'type-stars-only',
    hooks: {
      onBuildDone: ({ files }) => {
        for (const file of files) {
          if (!file.dts || file.kind !== 'entry-point') continue;
          const text = readFileSync(file.fullPath, 'utf8');
          if (!text.includes(star)) continue;
          writeFileSync(
            file.fullPath,
            text.replaceAll(star, `export type * from "${from}";`)
          );
        }
      },
    },
  };
}

function withoutInternal(
  ts: typeof import('typescript'),
  text: string
): string {
  const source = ts.createSourceFile(
    'entry.d.ts',
    text,
    ts.ScriptTarget.Latest,
    true
  );
  const internal = new Set<string>();
  const tagged = (node: import('typescript').Node): boolean =>
    ts.getJSDocTags(node).some(tag => tag.tagName.text === 'internal');
  for (const statement of source.statements) {
    if (ts.isVariableStatement(statement)) {
      for (const declaration of statement.declarationList.declarations)
        if (ts.isIdentifier(declaration.name) && tagged(declaration))
          internal.add(declaration.name.text);
    } else if (
      (ts.isFunctionDeclaration(statement) ||
        ts.isClassDeclaration(statement) ||
        ts.isInterfaceDeclaration(statement) ||
        ts.isTypeAliasDeclaration(statement)) &&
      statement.name &&
      tagged(statement)
    )
      internal.add(statement.name.text);
  }
  if (internal.size === 0) return text;
  let out = text;
  const lists = source.statements.filter(
    (s): s is import('typescript').ExportDeclaration =>
      ts.isExportDeclaration(s) &&
      !s.moduleSpecifier &&
      s.exportClause !== undefined &&
      ts.isNamedExports(s.exportClause)
  );
  for (const list of lists.reverse()) {
    const clause = list.exportClause as import('typescript').NamedExports;
    const kept = clause.elements.filter(
      element => !internal.has((element.propertyName ?? element.name).text)
    );
    if (kept.length === clause.elements.length) continue;
    const written = `export ${list.isTypeOnly ? 'type ' : ''}{ ${kept
      .map(element => element.getText(source))
      .join(', ')} };`;
    out =
      out.slice(0, list.getStart(source)) + written + out.slice(list.getEnd());
  }
  return out;
}
