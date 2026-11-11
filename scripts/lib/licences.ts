import {
  existsSync,
  lstatSync,
  readdirSync,
  readFileSync,
  realpathSync,
} from 'node:fs';
import { basename, dirname, join, relative } from 'node:path';
import { type Expression, parseSpdx } from './spdx';
import { listWorkspaces, type Manifest, readManifest } from './workspace';

export interface LicenceException {
  /* A package name, or a prefix ending in `*` for a family of platform
     packages (`@resvg/resvg-js*`). */
  package: string;
  /* The one SPDX identifier this exception accepts for that package. */
  licence: string;
  /* `anywhere`: allowed even in what packages/* ship. `not-shipped`: allowed
     only in dev tooling. */
  scope: 'anywhere' | 'not-shipped';
  reason: string;
}

export interface LicencePolicy {
  allowed: string[];
  exceptions: LicenceException[];
}

export interface InstalledPackage {
  name: string;
  version: string;
  dir: string;
  /* The licence as written in package.json, normalised to one string, or
     undefined when there is none. */
  licence: string | undefined;
  /* In the production closure of packages/*: what Drawsmith ships. */
  shipped: boolean;
  /* For shipped packages, the first workspace package that pulls it in. */
  via?: string;
  workspace: boolean;
}

export type Verdict =
  | { status: 'allowed' }
  | { status: 'exception'; exceptions: LicenceException[] }
  | { status: 'denied'; why: string };

export interface Finding {
  pkg: InstalledPackage;
  verdict: Verdict;
}

export interface LicenceReport {
  findings: Finding[];
  /* Required dependencies that were not found on disk. */
  missing: string[];
  /* Exceptions that matched nothing installed today. */
  unusedExceptions: LicenceException[];
}

/* Strong and library copyleft: GPL, LGPL and AGPL in any version or form.
   Never allowed in what packages/* ship, whatever the policy file says. */
const ALWAYS_DENIED = /^(A|L)?GPL($|[-+])/i;

/* license: "MIT" is the norm. Older manifests use { type } or an array of
   them, which meant "any of these". */
export function licenceField(manifest: Manifest): string | undefined {
  function one(value: unknown): string | undefined {
    if (typeof value === 'string') return value.trim() || undefined;
    if (value && typeof value === 'object' && 'type' in value) {
      return one((value as { type: unknown }).type);
    }
    return undefined;
  }
  const single = one(manifest.license);
  if (single) return single;
  if (Array.isArray(manifest.licenses)) {
    const ids = manifest.licenses.map(one).filter(Boolean);
    if (ids.length === 1) return ids[0];
    if (ids.length > 1) return `(${ids.join(' OR ')})`;
  }
  return one(manifest.licenses);
}

function exceptionMatches(rule: LicenceException, name: string): boolean {
  return rule.package.endsWith('*')
    ? name.startsWith(rule.package.slice(0, -1))
    : name === rule.package;
}

export function judge(pkg: InstalledPackage, policy: LicencePolicy): Verdict {
  if (pkg.licence === undefined) {
    return { status: 'denied', why: 'no licence in package.json' };
  }
  let expression: Expression;
  try {
    expression = parseSpdx(pkg.licence);
  } catch (error) {
    return {
      status: 'denied',
      why: `unreadable licence "${pkg.licence}" (${(error as Error).message})`,
    };
  }
  const allowed = new Set(policy.allowed.map(id => id.toLowerCase()));

  interface Result {
    ok: boolean;
    used: LicenceException[];
    why: string;
  }
  function evaluate(node: Expression): Result {
    if (node.kind === 'licence') {
      const id = node.id.replace(/\+$/, '');
      const rule = policy.exceptions.find(
        r =>
          exceptionMatches(r, pkg.name) &&
          r.licence.toLowerCase() === id.toLowerCase()
      );
      if (ALWAYS_DENIED.test(id)) {
        /* Never in what packages/* ship. Outside it (a build tool's native
           binary, say) only by a not-shipped exception naming the package. */
        if (!pkg.shipped && rule?.scope === 'not-shipped') {
          return { ok: true, used: [rule], why: '' };
        }
        return {
          ok: false,
          used: [],
          why: pkg.shipped
            ? `${node.id} is never allowed in what packages/* ship`
            : `${node.id} is copyleft and has no not-shipped exception`,
        };
      }
      /* A `WITH` clause only ever adds permissions, so it is ignored. */
      if (allowed.has(id.toLowerCase())) {
        return { ok: true, used: [], why: '' };
      }
      if (rule && (rule.scope === 'anywhere' || !pkg.shipped)) {
        return { ok: true, used: [rule], why: '' };
      }
      if (rule) {
        return {
          ok: false,
          used: [],
          why: `${node.id} is excepted only outside what packages/* ship`,
        };
      }
      return { ok: false, used: [], why: `${node.id} is not on the allowlist` };
    }
    const left = evaluate(node.left);
    const right = evaluate(node.right);
    if (node.kind === 'and') {
      return left.ok && right.ok
        ? { ok: true, used: [...left.used, ...right.used], why: '' }
        : { ok: false, used: [], why: left.ok ? right.why : left.why };
    }
    /* OR: any branch will do; prefer the one that needs no exception. */
    const passing = [left, right]
      .filter(r => r.ok)
      .sort((a, b) => a.used.length - b.used.length);
    return passing[0] ?? { ok: false, used: [], why: left.why };
  }

  const result = evaluate(expression);
  if (!result.ok) return { status: 'denied', why: result.why };
  return result.used.length > 0
    ? { status: 'exception', exceptions: result.used }
    : { status: 'allowed' };
}

/* Every real package folder under a node_modules tree. Follows Bun's
   isolated layout (node_modules/.bun/<name>@<version>/node_modules/<name>)
   as well as a hoisted one. Symlinks are followed and folders de-duplicated
   by real path, so each installed copy is counted once. */
export function installedPackageDirs(root: string): string[] {
  const found = new Set<string>();
  const visited = new Set<string>();

  function walkNodeModules(folder: string): void {
    if (!existsSync(folder)) return;
    const real = realpathSync(folder);
    if (visited.has(real)) return;
    visited.add(real);
    for (const entry of readdirSync(real)) {
      if (entry === '.bin' || entry === '.cache') continue;
      const path = join(real, entry);
      if (entry === '.bun') {
        for (const store of readdirSync(path)) {
          if (store === 'node_modules') walkNodeModules(join(path, store));
          else walkNodeModules(join(path, store, 'node_modules'));
        }
      } else if (entry.startsWith('@')) {
        if (!isDirectory(path)) continue;
        for (const scoped of readdirSync(path)) {
          visitPackage(join(path, scoped));
        }
      } else if (!entry.startsWith('.')) {
        visitPackage(path);
      }
    }
  }
  function visitPackage(path: string): void {
    if (!isDirectory(path) || !existsSync(join(path, 'package.json'))) return;
    const real = realpathSync(path);
    if (!found.has(real)) {
      found.add(real);
      walkNodeModules(join(real, 'node_modules'));
    }
  }
  function isDirectory(path: string): boolean {
    try {
      return lstatSync(realpathSync(path)).isDirectory();
    } catch {
      return false;
    }
  }

  walkNodeModules(join(root, 'node_modules'));
  for (const workspace of listWorkspaces(root)) {
    walkNodeModules(join(workspace.dir, 'node_modules'));
  }
  return [...found].sort();
}

/* Node's lookup: <dir>/node_modules/<name>, then each parent's. */
function resolvePackage(from: string, name: string): string | undefined {
  let dir = from;
  for (;;) {
    if (basename(dir) !== 'node_modules') {
      const candidate = join(dir, 'node_modules', name);
      if (existsSync(join(candidate, 'package.json'))) {
        return realpathSync(candidate);
      }
    }
    const parent = dirname(dir);
    if (parent === dir) return undefined;
    dir = parent;
  }
}

export function checkLicences(
  root: string,
  policy: LicencePolicy
): LicenceReport {
  const packages = new Map<string, InstalledPackage>();
  function record(dir: string, workspace: boolean): InstalledPackage {
    const existing = packages.get(dir);
    if (existing) return existing;
    const manifest = readManifest(dir);
    const pkg: InstalledPackage = {
      name: manifest.name ?? relative(root, dir),
      version: manifest.version ?? '?',
      dir,
      licence: licenceField(manifest),
      shipped: false,
      workspace,
    };
    packages.set(dir, pkg);
    return pkg;
  }

  const workspaces = listWorkspaces(root);
  record(realpathSync(root), true);
  for (const workspace of workspaces) record(realpathSync(workspace.dir), true);
  for (const dir of installedPackageDirs(root)) record(dir, false);

  /* The production closure of packages/*: dependencies, optional and peer
     dependencies, followed transitively. Dev dependencies of a package are
     not followed: they never reach a consumer. */
  const missing: string[] = [];
  const queue: [string, string][] = workspaces
    .filter(w => w.path.startsWith('packages/'))
    .map(w => [realpathSync(w.dir), w.manifest.name ?? w.path]);
  const seen = new Set<string>();
  while (queue.length > 0) {
    const next = queue.shift();
    if (!next) break;
    const [dir, via] = next;
    if (seen.has(dir)) continue;
    seen.add(dir);
    const pkg = record(dir, false);
    pkg.shipped = true;
    pkg.via ??= via;
    const manifest = readManifest(dir);
    const groups: [Record<string, string> | undefined, boolean][] = [
      [manifest.dependencies, true],
      [manifest.optionalDependencies, false],
      [manifest.peerDependencies, false],
    ];
    for (const [group, required] of groups) {
      for (const name of Object.keys(group ?? {})) {
        const resolved = resolvePackage(dir, name);
        if (resolved) queue.push([resolved, via]);
        else if (required && !manifest.optionalDependencies?.[name]) {
          missing.push(`${name} (needed by ${pkg.name}, via ${via})`);
        }
      }
    }
  }

  const findings = [...packages.values()]
    .sort((a, b) => a.name.localeCompare(b.name) || a.dir.localeCompare(b.dir))
    .map(pkg => ({ pkg, verdict: judge(pkg, policy) }));
  const used = new Set(
    findings.flatMap(f =>
      f.verdict.status === 'exception' ? f.verdict.exceptions : []
    )
  );
  return {
    findings,
    missing,
    unusedExceptions: policy.exceptions.filter(rule => !used.has(rule)),
  };
}

export function readPolicy(path: string): LicencePolicy {
  const policy: LicencePolicy = JSON.parse(readFileSync(path, 'utf8'));
  for (const rule of policy.exceptions) {
    if (!rule.reason?.trim()) {
      throw new Error(`exception for ${rule.package} has no reason`);
    }
    if (rule.scope !== 'anywhere' && rule.scope !== 'not-shipped') {
      throw new Error(`exception for ${rule.package} has no valid scope`);
    }
    if (ALWAYS_DENIED.test(rule.licence) && rule.scope !== 'not-shipped') {
      throw new Error(
        `exception for ${rule.package}: ${rule.licence} can only ever be ` +
          'excepted outside what packages/* ship (scope "not-shipped")'
      );
    }
  }
  return policy;
}
