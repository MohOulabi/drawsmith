import { referenceModel } from '../reference/data';
import {
  type CliCommand,
  type ClosedList,
  KIND_WORDS,
  type RefItem,
  type RefPackageModel,
  type RefPageModel,
  type UsedIn,
} from '../reference/model';
import type { Member, UnionMember } from '../reference/type-doc';
import { markdownHref } from './address';
import { block, cell, comment, memberTables, words } from './api-tables';
import { fence } from './fence';

/*
 * The reference area in Markdown, written from the same reference model
 * its pages are drawn from (`components/reference-area.tsx`), in the shape
 * the guides' entries have: each entry a heading with its name and kind,
 * its comment, its import line and signature as code, then its props,
 * parameters, fields, members and return value as tables, what it throws,
 * its closed list of values and the guides that use it. Nothing here
 * knows which pages there are: a page prints whatever the model gives it.
 */

/** The package with this id, from the model. */
function packageModel(id: string): RefPackageModel {
  const found = referenceModel().packages.find(p => p.id === id);
  if (!found)
    throw new Error(
      `the reference data has no package ${id}: run \`bun scripts/reference-data.ts\` from site/`
    );
  return found;
}

/** "Used in", as one line of links. */
function usedLine(used: readonly UsedIn[]): string {
  if (!used.length) return '';
  return `Used in ${used.map(u => `[${u.title}](${markdownHref(u.href)})`).join(', ')}.`;
}

/** Members as tables: the entry's own first, then each interface they
 *  come from, and the fields of a type the platform documents as one
 *  sentence. */
function membersByOrigin(members: readonly Member[], page: string): string {
  const own = members.filter(m => !m.foreign);
  const foreign = members.filter(m => m.foreign);
  const groups: { from?: string; members: Member[] }[] = [];
  for (const m of own) {
    const group = groups.find(g => g.from === m.from);
    if (group) group.members.push(m);
    else groups.push({ ...(m.from ? { from: m.from } : {}), members: [m] });
  }
  groups.sort((a, b) => (a.from ? 1 : 0) - (b.from ? 1 : 0));
  const out = groups.map(g =>
    groups.length > 1
      ? `${g.from ? `From \`${g.from}\`` : 'Its own'}:\n\n${memberTables(g.members, page)}`
      : memberTables(g.members, page)
  );
  for (const f of foreign)
    out.push(
      `It also takes every field of ${f.type
        .split(', ')
        .map(t => `\`${t}\``)
        .join(', ')}, as their own documentation describes them.`
    );
  return out.join('\n\n');
}

/** The `status` a member of a result union carries, when it has one. */
function statusOf(m: UnionMember): string | undefined {
  const status = m.fields?.find(f => f.name === 'status' || f.name === 'ok');
  return status && /^['"\w]+$/.test(status.type)
    ? `${status.name}: ${status.type}`
    : undefined;
}

/** The members of a union as a table: each value, what it carries and
 *  what it means. */
function unionTable(members: readonly UnionMember[], page: string): string {
  const carries = members.some(m => m.fields?.length);
  const head = carries
    ? '| Member | What it carries | What it means |\n| --- | --- | --- |'
    : '| Member | What it means |\n| --- | --- |';
  const rows = members.map(m => {
    const status = statusOf(m);
    const value = cell(`\`${m.value}\`${status ? ` (\`${status}\`)` : ''}`);
    const fields = (m.fields ?? [])
      .filter(f => !f.foreign)
      .map(f => `\`${f.name}${f.optional ? '?' : ''}\``)
      .join(', ');
    const about = m.about ? cell(words(m.about, page)) : '';
    return carries
      ? `| ${value} | ${fields} | ${about} |`
      : `| ${value} | ${about} |`;
  });
  return [head, ...rows].join('\n');
}

/** A closed list of values as a table, with whether it may grow. */
function listTable(list: ClosedList, page: string): string {
  const meanings = list.values.some(v => v.about);
  const rows = list.values.map(v =>
    meanings
      ? `| \`${cell(v.value)}\` | ${v.about ? cell(words(v.about, page)) : ''} |`
      : `| \`${cell(v.value)}\` |`
  );
  const head = meanings
    ? '| Value | What it means |\n| --- | --- |'
    : '| Value |\n| --- |';
  const growth = list.growth
    ? `${list.growth === 'Fixed' ? 'This list is fixed.' : 'This list may grow in a minor release.'}${list.unknown ? ` A value you do not know: ${words(list.unknown, page)}` : ''}`
    : '';
  return [`**Its values:**`, [head, ...rows].join('\n'), growth]
    .filter(Boolean)
    .join('\n\n');
}

/** The heading of an entry, as the page writes it: its name, then its
 *  kind. */
export function entryHeading(name: string, kind: string): string {
  return `### \`${name}\` (${kind})`;
}

/** One entry of a reference page, in the shape every entry has. */
export function referenceEntry(item: RefItem, page: string): string {
  const kind = KIND_WORDS[item.kind];
  if (item.passedOn)
    return [
      entryHeading(item.name, kind),
      item.sentence ? words(item.sentence, page) : '',
      `Imported from \`${item.entry}\` too. Its entry is in [\`${item.passedOn.entry}\`](${markdownHref(item.passedOn.href)}).`,
    ]
      .filter(Boolean)
      .join('\n\n');
  const doc = item.doc;
  if (!doc) return entryHeading(item.name, kind);
  const props = item.kind === 'component' ? doc.params[0] : undefined;
  const out: string[] = [
    entryHeading(item.name, kind),
    doc.about
      ? comment(doc.about, page)
      : 'The code gives this no comment yet.',
    fence(
      `import ${item.kind === 'type' ? 'type ' : ''}{ ${item.name} } from '${item.entry}';\n\n${doc.signature}`,
      'ts',
      item.entry
    ),
  ];
  if (item.alsoFrom.length)
    out.push(
      `Also exported from ${item.alsoFrom.map(e => `\`${e}\``).join(', ')}.`
    );
  if (props?.open?.length)
    out.push(
      `**Props, all ${props.open.filter(m => !m.foreign).length} of \`${props.openName ?? props.type}\`:**`,
      membersByOrigin(props.open, page)
    );
  else if (doc.params.length)
    out.push('**Parameters:**', membersByOrigin(doc.params, page));
  if (doc.fields.length)
    out.push(
      `**${item.kind === 'type' ? 'Fields' : 'What it holds'}, all ${doc.fields.filter(m => !m.foreign).length}:**`,
      membersByOrigin(doc.fields, page)
    );
  if (doc.union.length && !item.list)
    out.push('**One of:**', unionTable(doc.union, page));
  const returns = doc.returns;
  if (
    returns &&
    !/^(void|undefined)$/.test(returns.type) &&
    item.kind !== 'component'
  ) {
    out.push(`**Returns \`${cell(returns.type)}\`.**`);
    if (returns.about) out.push(words(returns.about, page));
    if (returns.union?.length) out.push(unionTable(returns.union, page));
    else if (returns.open?.length)
      out.push(membersByOrigin(returns.open, page));
  }
  if (item.throws.length)
    out.push(
      '**Throws:**',
      item.throws.map(t => `- ${words(t, page)}`).join('\n')
    );
  if (item.list) out.push(listTable(item.list, page));
  out.push(usedLine(item.usedIn));
  return out.filter(Boolean).join('\n\n');
}

/** The import lines of a page: for each entry it reads, the functions,
 *  components and hooks it holds, when there are few enough to read. */
function importLines(page: RefPageModel): string {
  const byEntry = new Map<string, string[]>();
  for (const group of page.groups)
    for (const item of group.items) {
      if (item.passedOn || item.kind === 'type') continue;
      byEntry.set(item.entry, [...(byEntry.get(item.entry) ?? []), item.name]);
    }
  return [...byEntry]
    .filter(([, names]) => names.length <= 10)
    .map(([entry, names]) =>
      names.join(', ').length > 50
        ? `import {\n  ${names.join(',\n  ')},\n} from '${entry}';`
        : `import { ${names.join(', ')} } from '${entry}';`
    )
    .join('\n');
}

/** One command of the command line: its usage, what it does and every
 *  flag. */
function cliCommand(command: CliCommand): string {
  const page = '/docs/reference/cli/commands';
  const about = command.about
    .split(/\n\s*\n/)
    .filter(b => b.trim())
    .map(part =>
      /^\s{2}/m.test(part) && part.split('\n').every(l => /^\s{2}|:$/.test(l))
        ? fence(part, 'text')
        : words(part, page)
    )
    .join('\n\n');
  const flags = command.flags.length
    ? [
        `**${command.name === 'drawsmith' ? 'Flags every command takes' : 'Flags'}:**`,
        [
          '| Flag | What it does |',
          '| --- | --- |',
          ...command.flags.map(
            f => `| \`${cell(f.flags)}\` | ${cell(words(f.about, page))} |`
          ),
        ].join('\n'),
      ].join('\n\n')
    : '';
  return [
    `## ${command.name === 'drawsmith' ? 'Every command' : `\`${command.name}\``}`,
    words(command.title, page),
    fence(command.usage, 'sh'),
    about,
    flags,
    command.after ? fence(command.after, 'text') : '',
  ]
    .filter(Boolean)
    .join('\n\n');
}

/** What a reference page shows after its entries, besides them: the
 *  command line's commands, or a table the page draws from the code,
 *  printed by `drawn` from the page's own component. */
export type ReferenceExtra = (extra: string) => Promise<string>;

/** One reference page: its import lines, then each group of entries
 *  under its heading, then what the page shows from the code besides. */
export async function referencePage(
  { pkg: id, page: slug }: { pkg: string; page: string },
  extra: ReferenceExtra
): Promise<string> {
  const pkg = packageModel(id);
  const page = pkg.pages.find(p => p.slug === slug);
  if (!page) throw new Error(`the reference has no page ${id}/${slug}`);
  const imports = importLines(page);
  const out: string[] = [];
  if (imports) out.push(fence(imports, 'ts'));
  for (const group of page.groups.filter(g => g.items.length))
    out.push(
      `## ${group.title}`,
      ...group.items.map(item => referenceEntry(item, page.address))
    );
  if (page.extra === 'cli-commands')
    out.push(...referenceModel().cli.map(cliCommand));
  else if (page.extra === 'editor-parts')
    // The pages its names moved to, as the page lists them.
    out.push(
      pkg.pages
        .filter(p => p.splitFrom === slug)
        .map(p => `- [${p.title}](${markdownHref(p.address)}): ${p.about}`)
        .join('\n')
    );
  else if (page.extra) out.push(await extra(page.extra));
  return block(out.filter(Boolean).join('\n\n'));
}

/** A number of things, in words: "1 page", "3 pages". */
function count(n: number, thing: string): string {
  return `${n} ${thing}${n === 1 ? '' : 's'}`;
}

/** The reference's home: every package, what it is, how to install it
 *  and its entry points. */
export function referenceHome(): string {
  return block(
    referenceModel()
      .packages.map(pkg => {
        const entries = pkg.entries.filter(e => e.count > 0);
        return [
          `- [${pkg.name.startsWith('@') ? `\`${pkg.name}\`` : pkg.name}](${markdownHref(pkg.address)}): ${pkg.about} ${count(entries.length, 'entry point')}, ${count(pkg.pages.length, 'page')}.`,
          `  Install: \`${pkg.install.trim()}\`.`,
          entries.length
            ? `  Entry points: ${entries.map(e => `\`${e.name}\``).join(', ')}.`
            : '',
        ]
          .filter(Boolean)
          .join('\n');
      })
      .join('\n')
  );
}
