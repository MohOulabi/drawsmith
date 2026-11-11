/* Licence check. Walks every package installed under node_modules (Bun's
   isolated store included) plus the workspaces themselves, and checks each
   licence against scripts/licence-policy.json. Strictest on the production
   closure of packages/*, which is what Drawsmith ships.

   Usage: bun scripts/check-licences.ts [--root <repository root>] */
import { join, resolve } from 'node:path';
import { checkLicences, type Finding, readPolicy } from './lib/licences';
import { argument } from './lib/workspace';

const ROOT = resolve(argument('root') ?? join(import.meta.dir, '..'));
const policy = readPolicy(join(ROOT, 'scripts/licence-policy.json'));
const report = checkLicences(ROOT, policy);

function countByLicence(findings: Finding[]): string {
  const counts = new Map<string, number>();
  for (const { pkg } of findings) {
    const key = pkg.licence ?? '(none)';
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return [...counts]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([licence, count]) => `  ${String(count).padStart(4)}  ${licence}`)
    .join('\n');
}

function label({ pkg }: Finding): string {
  return `${pkg.name}@${pkg.version}`;
}

const shipped = report.findings.filter(f => f.pkg.shipped);
const rest = report.findings.filter(f => !f.pkg.shipped);
console.log(
  `What packages/* ship (production closure): ${shipped.length} packages\n` +
    countByLicence(shipped)
);
console.log(
  `\nDev tooling and the root: ${rest.length} packages\n${countByLicence(rest)}`
);

const excepted = report.findings.filter(f => f.verdict.status === 'exception');
if (excepted.length > 0) {
  console.log('\nAllowed by a named exception:');
  for (const finding of excepted) {
    if (finding.verdict.status !== 'exception') continue;
    for (const rule of finding.verdict.exceptions) {
      console.log(
        `  ${label(finding)} (${finding.pkg.licence}; ` +
          `${finding.pkg.shipped ? `shipped via ${finding.pkg.via}` : 'not shipped'}): ` +
          rule.reason
      );
    }
  }
}
if (report.unusedExceptions.length > 0) {
  console.log('\nExceptions that match nothing installed today:');
  for (const rule of report.unusedExceptions) {
    console.log(`  ${rule.package} (${rule.licence})`);
  }
}

const denied = report.findings.filter(f => f.verdict.status === 'denied');
const problems = [
  ...denied.map(finding => {
    const why = finding.verdict.status === 'denied' ? finding.verdict.why : '';
    const where = finding.pkg.shipped
      ? `SHIPPED via ${finding.pkg.via}`
      : 'dev tooling';
    return `${label(finding)} [${where}]: ${why}\n    at ${finding.pkg.dir}`;
  }),
  ...report.missing.map(name => `not installed: ${name}`),
];
if (problems.length > 0) {
  console.error(`\nLicence check failed:\n- ${problems.join('\n- ')}`);
  console.error(
    '\nRemove the dependency, or, if its licence is acceptable, add a named ' +
      'exception with its reason to scripts/licence-policy.json. A missing ' +
      'licence cannot be excepted, and nor can GPL, LGPL or AGPL in what ' +
      'packages/* ship.'
  );
  process.exit(1);
}
console.log(
  `\nLicence check passed: ${report.findings.length} packages, ` +
    `${shipped.length} of them shipped.`
);
