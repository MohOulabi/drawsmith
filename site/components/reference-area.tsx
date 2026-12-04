import Link from 'next/link';
import type { ReactNode } from 'react';
import { highlightCode } from '~/lib/highlight';
import type { OldReferenceAnchors } from '~/lib/moved';
import { readPackages } from '~/lib/packages';
import { referenceModel } from '~/lib/reference/data';
import {
  type CliCommand,
  type ClosedList,
  KIND_WORDS,
  memberId,
  type RefItem,
  type RefPackageModel,
  type RefPageModel,
  type UsedIn,
} from '~/lib/reference/model';
import { linkFor } from '~/lib/reference/names';
import type { Member, UnionMember } from '~/lib/reference/type-doc';
import {
  Paragraphs as PlainParagraphs,
  Words as PlainWords,
} from '~/lib/reference/words';
import { TypeText } from './api';
import { IconReference, RegistrySlots } from './reference';

/*
 * The reference area, drawn from the reference model the data script
 * makes from the packages' declarations: a home listing every package, a
 * hub per package, and its pages, each entry in the same shape. Nothing
 * here describes a name by hand; every sentence about one is its doc
 * comment.
 */

/** A comment's words, each code name with an entry linked to it. */
function Words({ text, page }: { text: string; page: string }) {
  return <PlainWords text={text} link={code => linkFor(code, page)} />;
}

function Paragraphs({ text, page }: { text: string; page: string }) {
  return <PlainParagraphs text={text} link={code => linkFor(code, page)} />;
}

/** Text on one line, for comparing comments. */
function flat(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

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
function UsedLine({ used }: { used: UsedIn[] }) {
  if (!used.length) return null;
  return (
    <p className='api-used'>
      Used in{' '}
      {used.map((u, i) => (
        <span key={u.href}>
          {i > 0 ? ', ' : null}
          <Link href={u.href}>{u.title}</Link>
        </span>
      ))}
      .
    </p>
  );
}

/* ----------------------------------------------------------- the home */

/** Every package of the reference, with what it is, its install line and
 *  its entry points, as its Markdown form prints them. */
export function ReferenceHome() {
  return (
    <div className='reference-packages'>
      {referenceModel().packages.map(pkg => {
        const about = pkg.about;
        const entries = pkg.entries.filter(e => e.count > 0);
        return (
          <section
            key={pkg.id}
            className='reference-package'
            id={`package-${pkg.id}`}
          >
            <Link href={pkg.address}>
              <code>{pkg.name}</code>
            </Link>
            <p className='reference-line'>{about}</p>
            <p className='reference-line'>
              <code>{pkg.install.trim()}</code>
            </p>
            <p className='reference-count'>
              {entries.length}{' '}
              {entries.length === 1 ? 'entry point' : 'entry points'},{' '}
              {pkg.pages.length} {pkg.pages.length === 1 ? 'page' : 'pages'}:{' '}
              {entries.map((e, i) => (
                <span key={e.name}>
                  {i > 0 ? ', ' : null}
                  <code>{e.name}</code>
                </span>
              ))}
            </p>
          </section>
        );
      })}
    </div>
  );
}

/* ----------------------------------------------------------- a hub */

/** What one entry point holds, in the docs' words, and its size budget. */
function holdsOf(name: string): { holds?: string; budgetKb?: number } {
  for (const pkg of readPackages())
    for (const e of pkg.entries)
      if (e.name === name)
        return {
          ...(e.holds ? { holds: e.holds } : {}),
          ...(e.budgetKb !== undefined ? { budgetKb: e.budgetKb } : {}),
        };
  return {};
}

/** A package's hub: its install line, its entry points with what each
 *  holds, its pages and the guides that use it. */
export async function ReferenceHub({ pkg: id }: { pkg: string }) {
  const pkg = packageModel(id);
  const page = pkg.address;
  const npm = readPackages().find(p =>
    pkg.entries.some(e => e.name === p.name || e.name.startsWith(`${p.name}/`))
  );
  // Every entry the package's own list names (stylesheets and schemas
  // too), and for the ready-made editor each of its files.
  const listed =
    npm && pkg.id !== 'react-edit' && pkg.id !== 'react'
      ? npm.entries.map(e => e.name)
      : pkg.entries.map(e => e.name);
  const rows = [
    ...new Set([
      ...listed,
      ...pkg.entries.filter(e => e.count > 0).map(e => e.name),
    ]),
  ].filter(name =>
    pkg.id === 'react'
      ? !name.endsWith('/edit')
      : pkg.id === 'react-edit'
        ? name.endsWith('/edit')
        : true
  );
  if (pkg.id === 'react')
    rows.push(
      ...(npm?.entries
        .map(e => e.name)
        .filter(n => n.includes('/internal/') && !rows.includes(n)) ?? [])
    );
  return (
    <>
      <h2 id='install'>Install</h2>
      {await highlightCode(pkg.install, 'sh')}
      <h2 id='entry-points'>Entry points</h2>
      <div
        className='table-wrap'
        // A wide table scrolls on its own, so it takes the keyboard too.
        // biome-ignore lint/a11y/noNoninteractiveTabindex: a scrolling region needs focus to scroll by keys
        tabIndex={0}
      >
        <table className='reference-table'>
          <thead>
            <tr>
              <th scope='col'>Entry</th>
              <th scope='col'>What it holds</th>
              <th scope='col'>Names</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(name => {
              const model = pkg.entries.find(e => e.name === name);
              const { holds, budgetKb } = holdsOf(name);
              const words =
                holds ??
                (model?.loads ||
                  (name.includes('/internal/')
                    ? 'Loaded by other entries when needed, not for hosts'
                    : ''));
              return (
                <tr
                  key={name}
                  id={`entry-${name.replace(/[^a-z0-9]+/gi, '-')}`}
                >
                  <td>
                    <code>{name}</code>
                  </td>
                  <td>
                    {words ? (
                      <Words
                        text={/[.!?]$/.test(words) ? words : `${words}.`}
                        page={page}
                      />
                    ) : null}
                    {budgetKb !== undefined ? (
                      <span className='reference-budget'>
                        {' '}
                        At most {budgetKb} kB gzipped.
                      </span>
                    ) : null}
                  </td>
                  <td>
                    {model?.count ? (
                      <>
                        {model.count} on{' '}
                        {model.pages.map((p, i) => (
                          <span key={p}>
                            {i > 0 ? ', ' : null}
                            <Link href={p}>
                              {pkg.pages.find(x => x.address === p)?.title}
                            </Link>
                          </span>
                        ))}
                      </>
                    ) : (
                      'none'
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <h2 id='pages'>Its reference pages</h2>
      <ul className='reference-pages'>
        {pkg.pages.map(p => (
          <li key={p.slug}>
            <Link href={p.address}>{p.title}</Link>:{' '}
            <Words text={p.about} page={page} />
          </li>
        ))}
      </ul>
      {pkg.usedIn.length ? (
        <>
          <h2 id='guides'>The guides that use it</h2>
          <ul className='reference-pages'>
            {pkg.usedIn.map(u => (
              <li key={u.href}>
                <Link href={u.href}>{u.title}</Link>
              </li>
            ))}
          </ul>
        </>
      ) : null}
    </>
  );
}

/* --------------------------------------------------------- an entry */

/** The props or fields of one member list, grouped by the interface
 *  each comes from, the entry's own first. */
function byOrigin(members: Member[]): { from?: string; members: Member[] }[] {
  const out: { from?: string; members: Member[] }[] = [];
  for (const m of members) {
    const last = out.find(g => g.from === m.from);
    if (last) last.members.push(m);
    else out.push({ ...(m.from ? { from: m.from } : {}), members: [m] });
  }
  return out.sort((a, b) => (a.from ? 1 : 0) - (b.from ? 1 : 0));
}

/** One parameter, prop or field: name, type, whether it is required,
 *  its default where the code states one, and its comment, with an
 *  object's fields or a callback's parameters one level in. */
function MemberRow({
  member,
  owner,
  path,
  dataPath,
  page,
  depth,
  shown,
}: {
  member: Member;
  owner: string;
  /** Types whose own entry is on this page: a parameter of one of them
   *  links there rather than opening its fields again. */
  shown?: ReadonlySet<string>;
  /** The names above it, for its anchor. */
  path: string[];
  /** The names above it as the code names them, for its default. */
  dataPath: string[];
  page: string;
  depth: number;
}) {
  if (member.foreign)
    return (
      <li className='api-member api-foreign'>
        <p className='api-about'>
          It also takes every field of{' '}
          {member.type.split(', ').map((t, i, all) => (
            <span key={t}>
              {i > 0 ? (i === all.length - 1 ? ' and ' : ', ') : null}
              <code>{t}</code>
            </span>
          ))}
          , as React documents them.
        </p>
      </li>
    );
  const id = memberId(owner, ...path, member.name);
  const inner = member.call?.params ?? member.open;
  const linked =
    depth === 0 &&
    !member.call &&
    member.openName !== undefined &&
    shown?.has(member.openName);
  return (
    <li className='api-member' id={id}>
      <div className='api-member-head'>
        <code className='api-name'>{member.name}</code>
        <TypeText text={member.type} />
        <span className='api-required'>
          {member.optional ? 'optional' : 'required'}
        </span>
        {member.default ? (
          <span
            className='api-default'
            data-default={`${owner}:${[...dataPath, member.name].join('.')}`}
          >
            default <code>{member.default}</code>
          </span>
        ) : null}
      </div>
      {member.about ? (
        <div className='api-about'>
          <Words text={member.about} page={page} />
        </div>
      ) : null}
      {member.union?.some(
        u => u.about && !flat(member.about).includes(flat(u.about))
      ) ? (
        <UnionTable members={member.union} page={page} />
      ) : null}
      {linked && member.openName ? (
        <LinkedFields
          member={member}
          type={member.openName}
          owner={owner}
          dataPath={[...dataPath, member.name]}
        />
      ) : null}
      {inner?.length && depth < 1 && !linked ? (
        <div className='api-nested'>
          <p className='api-nested-title'>
            {member.call ? (
              <>
                Its parameters. It returns{' '}
                <TypeText text={member.call.returns} />
              </>
            ) : (
              <>
                The fields of <TypeText text={member.openName ?? member.type} />
              </>
            )}
          </p>
          <ul className='api-members'>
            {inner.map(m => (
              <MemberRow
                key={m.name}
                member={m}
                owner={owner}
                path={[...path, member.name]}
                dataPath={[...dataPath, member.name]}
                page={page}
                depth={depth + 1}
              />
            ))}
          </ul>
        </div>
      ) : null}
    </li>
  );
}

/** A parameter whose type has its own entry on the page: the link to
 *  that entry's fields, and the defaults this function gives them, which
 *  the type's own entry cannot say. */
function LinkedFields({
  member,
  type,
  owner,
  dataPath,
}: {
  member: Member;
  type: string;
  owner: string;
  dataPath: string[];
}) {
  const given = (member.open ?? []).filter(f => f.default);
  return (
    <div className='api-nested'>
      <p className='api-nested-title'>
        Its fields are on <a href={`#${type}`}>{type}</a>
        {given.length ? (
          <>
            . The defaults {owner} gives them:{' '}
            {given.map((f, i) => (
              <span
                key={f.name}
                className='api-default'
                data-default={`${owner}:${[...dataPath, f.name].join('.')}`}
              >
                {i > 0 ? ', ' : null}
                <a href={`#${type}.${f.name}`}>
                  <code>{f.name}</code>
                </a>{' '}
                <code>{f.default}</code>
              </span>
            ))}
          </>
        ) : null}
        .
      </p>
    </div>
  );
}

/** Members, grouped by where each comes from when some are inherited. */
function Members({
  members,
  owner,
  path = [],
  dataPath = path,
  page,
  shown,
}: {
  members: Member[];
  owner: string;
  path?: string[];
  dataPath?: string[];
  page: string;
  shown?: ReadonlySet<string>;
}) {
  const groups = byOrigin(members);
  return (
    <>
      {groups.map(g => (
        <div key={g.from ?? 'own'}>
          {groups.length > 1 ? (
            <p className='api-nested-title'>
              {g.from ? (
                <>
                  From <TypeText text={g.from} />
                </>
              ) : (
                'Its own'
              )}
            </p>
          ) : null}
          <ul className='api-members'>
            {g.members.map(m => (
              <MemberRow
                key={m.name}
                member={m}
                owner={owner}
                path={path}
                dataPath={dataPath}
                page={page}
                depth={0}
                shown={shown}
              />
            ))}
          </ul>
        </div>
      ))}
    </>
  );
}

/** The members of a union: each value, what it carries and what it
 *  means. */
function UnionTable({
  members,
  page,
}: {
  members: UnionMember[];
  page: string;
}) {
  const carries = members.some(m => m.fields?.length);
  return (
    <div
      className='table-wrap'
      // A wide table scrolls on its own, so it takes the keyboard too.
      // biome-ignore lint/a11y/noNoninteractiveTabindex: a scrolling region needs focus to scroll by keys
      tabIndex={0}
    >
      <table className='reference-table api-union-table'>
        <thead>
          <tr>
            <th scope='col'>Member</th>
            {carries ? <th scope='col'>What it carries</th> : null}
            <th scope='col'>What it means</th>
          </tr>
        </thead>
        <tbody>
          {members.map(m => (
            <tr key={m.value}>
              <td>
                <TypeText text={m.value} />
                {statusOf(m) ? (
                  <>
                    {' '}
                    <code className='api-status'>{statusOf(m)}</code>
                  </>
                ) : null}
              </td>
              {carries ? (
                <td>
                  {(m.fields ?? [])
                    .filter(f => !f.foreign)
                    .map((f, i) => (
                      <span key={f.name}>
                        {i > 0 ? ', ' : null}
                        <code>
                          {f.name}
                          {f.optional ? '?' : ''}
                        </code>
                      </span>
                    ))}
                </td>
              ) : null}
              <td>{m.about ? <Words text={m.about} page={page} /> : null}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** The `status` a member of a result union carries, when it has one. */
function statusOf(m: UnionMember): string | undefined {
  const status = m.fields?.find(f => f.name === 'status' || f.name === 'ok');
  return status && /^['"\w]+$/.test(status.type)
    ? `${status.name}: ${status.type}`
    : undefined;
}

/** A closed list as a table, with whether it may grow. */
function ListTable({ list, page }: { list: ClosedList; page: string }) {
  const meanings = list.values.some(v => v.about);
  return (
    <>
      <p className='api-label'>Its values</p>
      <div
        className='table-wrap'
        // A wide table scrolls on its own, so it takes the keyboard too.
        // biome-ignore lint/a11y/noNoninteractiveTabindex: a scrolling region needs focus to scroll by keys
        tabIndex={0}
      >
        <table className='reference-table'>
          <thead>
            <tr>
              <th scope='col'>Value</th>
              {meanings ? <th scope='col'>What it means</th> : null}
            </tr>
          </thead>
          <tbody>
            {list.values.map(v => (
              <tr key={v.value}>
                <td>
                  <code>{v.value}</code>
                </td>
                {meanings ? (
                  <td>
                    {v.about ? <Words text={v.about} page={page} /> : null}
                  </td>
                ) : null}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {list.growth ? (
        <p className='api-list-note'>
          {list.growth === 'Fixed'
            ? 'This list is fixed.'
            : 'This list may grow in a minor release.'}
          {list.unknown ? (
            <>
              {' '}
              A value you do not know: <Words text={list.unknown} page={page} />
            </>
          ) : null}
        </p>
      ) : null}
    </>
  );
}

/** One entry, the same shape everywhere. */
async function Entry({
  item,
  page,
  shown,
}: {
  item: RefItem;
  page: string;
  shown: ReadonlySet<string>;
}) {
  const kind = KIND_WORDS[item.kind];
  if (item.passedOn)
    return (
      <section
        className='api-entry api-passed'
        id={item.name}
        data-api={item.name}
        data-kind={item.kind}
      >
        <h3>
          <a href={`#${item.name}`} className='api-title'>
            <code>{item.name}</code>
          </a>
          <span className='api-kind'>{kind}</span>
        </h3>
        {item.sentence ? (
          <p className='api-about'>
            <Words text={item.sentence} page={page} />
          </p>
        ) : null}
        <p className='api-more'>
          Imported from <code>{item.entry}</code> too. Its entry is in{' '}
          <Link href={item.passedOn.href}>
            <code>{item.passedOn.entry}</code>
          </Link>
          .
        </p>
      </section>
    );
  const doc = item.doc;
  if (!doc) return null;
  const isType = item.kind === 'type';
  const props = item.kind === 'component' ? doc.params[0] : undefined;
  return (
    <section
      className='api-entry'
      id={item.name}
      data-api={item.name}
      data-kind={item.kind}
      data-described={item.sentence ? 'yes' : 'no'}
    >
      <h3>
        <a href={`#${item.name}`} className='api-title'>
          <code>{item.name}</code>
        </a>
        <span className='api-kind'>{kind}</span>
      </h3>
      {doc.about ? (
        <div className='api-about'>
          <Paragraphs text={doc.about} page={page} />
        </div>
      ) : (
        <p className='api-about api-missing'>
          The code gives this no comment yet.
        </p>
      )}
      {
        await highlightCode(
          `import ${isType ? 'type ' : ''}{ ${item.name} } from '${item.entry}';\n\n${doc.signature}`,
          'ts',
          item.entry
        )
      }
      {item.alsoFrom.length ? (
        <p className='api-more'>
          Also exported from{' '}
          {item.alsoFrom.map((e, i) => (
            <span key={e}>
              {i > 0 ? ', ' : null}
              <code>{e}</code>
            </span>
          ))}
          .
        </p>
      ) : null}
      {props?.open?.length ? (
        <>
          <p className='api-label'>
            Props, all {props.open.filter(m => !m.foreign).length} of{' '}
            <TypeText text={props.openName ?? props.type} />
          </p>
          <Members
            members={props.open}
            owner={item.name}
            dataPath={[props.name]}
            page={page}
          />
        </>
      ) : doc.params.length ? (
        <>
          <p className='api-label'>Parameters</p>
          <Members
            members={doc.params}
            owner={item.name}
            page={page}
            shown={shown}
          />
        </>
      ) : null}
      {doc.fields.length ? (
        <>
          <p className='api-label'>
            {item.kind === 'type' ? 'Fields' : 'What it holds'}, all{' '}
            {doc.fields.filter(m => !m.foreign).length}
          </p>
          <Members members={doc.fields} owner={item.name} page={page} />
        </>
      ) : null}
      {doc.union.length && !item.list ? (
        <>
          <p className='api-label'>One of</p>
          <UnionTable members={doc.union} page={page} />
        </>
      ) : null}
      {doc.returns &&
      !/^(void|undefined)$/.test(doc.returns.type) &&
      item.kind !== 'component' ? (
        <>
          <p className='api-label'>
            Returns <TypeText text={doc.returns.type} />
          </p>
          {doc.returns.about ? (
            <p className='api-about'>
              <Words text={doc.returns.about} page={page} />
            </p>
          ) : null}
          {doc.returns.union?.length ? (
            <UnionTable members={doc.returns.union} page={page} />
          ) : doc.returns.open?.length ? (
            <Members
              members={doc.returns.open}
              owner={item.name}
              path={['returns']}
              page={page}
            />
          ) : null}
        </>
      ) : null}
      {item.throws.length ? (
        <>
          <p className='api-label'>Throws</p>
          <ul className='api-throws'>
            {item.throws.map(t => (
              <li key={t}>
                <Words text={t} page={page} />
              </li>
            ))}
          </ul>
        </>
      ) : null}
      {item.list ? <ListTable list={item.list} page={page} /> : null}
      <UsedLine used={item.usedIn} />
    </section>
  );
}

/* --------------------------------------------------------- a page */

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

/** Where the anchor of each field of a parameter that links to its
 *  type's entry now lands: `renderDiagram.options.colors` on the field
 *  `RenderDiagramOptions.colors`. */
function linkedAnchors(
  page: RefPageModel,
  shown: ReadonlySet<string>
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const group of page.groups)
    for (const item of group.items) {
      if (item.passedOn || item.kind === 'component' || !item.doc) continue;
      for (const param of item.doc.params) {
        const type = param.openName;
        if (!type || param.call || !shown.has(type)) continue;
        for (const f of param.open ?? [])
          if (!f.foreign)
            out[memberId(item.name, param.name, f.name)] = `${type}.${f.name}`;
      }
    }
  return out;
}

/** One reference page: its import lines, then its groups, each entry in
 *  the same shape, then the table the page shows from the code. */
export async function ReferencePage({
  pkg: id,
  page: slug,
}: {
  pkg: string;
  page: string;
}) {
  const pkg = packageModel(id);
  const page = pkg.pages.find(p => p.slug === slug);
  if (!page) throw new Error(`the reference has no page ${id}/${slug}`);
  const imports = importLines(page);
  const shown = new Set(
    page.groups.flatMap(g =>
      g.items.filter(i => !i.passedOn && i.kind === 'type').map(i => i.name)
    )
  );
  // An anchor that is now elsewhere: a parameter's field on its type's
  // entry on this page, or a name on a page split from this one.
  const moved: Record<string, string> = {
    ...Object.fromEntries(
      Object.entries(linkedAnchors(page, shown)).map(([k, v]) => [k, `#${v}`])
    ),
    ...splitAnchors(pkg, slug),
  };
  const groups = await Promise.all(
    page.groups
      .filter(g => g.items.length)
      .map(async group => (
        <section key={group.id} className='api-group'>
          <h2 id={group.id}>{group.title}</h2>
          <div className='api-entries'>
            {
              await Promise.all(
                group.items.map(item => (
                  <Entry
                    key={item.name}
                    item={item}
                    page={page.address}
                    shown={shown}
                  />
                ))
              )
            }
          </div>
        </section>
      ))
  );
  return (
    <>
      {imports ? await highlightCode(imports, 'ts') : null}
      {groups}
      {Object.keys(moved).length ? (
        <script
          // biome-ignore lint/security/noDangerouslySetInnerHtml: one fixed line, where anchors that moved now land
          dangerouslySetInnerHTML={{
            __html: `(function(){var m=${JSON.stringify(moved)};var h=decodeURIComponent(location.hash.slice(1));if(m[h])location.replace(m[h])})()`,
          }}
        />
      ) : null}
      {page.extra === 'cli-commands' ? <CliReference /> : null}
      {page.extra === 'editor-slots' ? <RegistrySlots /> : null}
      {page.extra === 'editor-parts' ? <EditorParts pkg={pkg} /> : null}
      {page.extra === 'icon-list' ? (
        <>
          <h2 id='pictures'>Every icon, drawn</h2>
          <IconReference />
        </>
      ) : null}
    </>
  );
}

/* ------------------------------------------- the editor's parts */

/** The pages the editor's parts are on. */
function EditorParts({ pkg }: { pkg: RefPackageModel }) {
  const pages = pkg.pages.filter(p => p.splitFrom === 'parts');
  return (
    <ul className='reference-pages'>
      {pages.map(p => (
        <li key={p.slug}>
          <Link href={p.address}>{p.title}</Link>: {p.about}
        </li>
      ))}
    </ul>
  );
}

/** Where the anchors of names that moved to a page split from this one
 *  now land: each name and each of its fields and props. */
function splitAnchors(
  pkg: RefPackageModel,
  slug: string
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const page of pkg.pages) {
    if (page.splitFrom !== slug) continue;
    for (const group of page.groups)
      for (const item of group.items) {
        out[item.name] = `${page.address}#${item.name}`;
        const fields = [
          ...(item.doc?.fields ?? []),
          ...(item.kind === 'component'
            ? (item.doc?.params[0]?.open ?? [])
            : []),
        ];
        for (const f of fields)
          if (!f.foreign) {
            const id = memberId(item.name, f.name);
            out[id] = `${page.address}#${id}`;
          }
      }
  }
  return out;
}

/* --------------------------------------------------- the command line */

/** One command of the command line: its usage, what it does and every
 *  flag. */
async function CliEntry({ command }: { command: CliCommand }) {
  const page = '/docs/reference/cli/commands';
  return (
    <section className='api-group' data-command={command.name}>
      <h2 id={command.id}>
        {command.name === 'drawsmith' ? (
          'Every command'
        ) : (
          <code>{command.name}</code>
        )}
      </h2>
      <p>
        <Words text={command.title} page={page} />
      </p>
      {await highlightCode(command.usage, 'sh')}
      {command.about ? (
        <div className='api-about'>
          {command.about.split(/\n\s*\n/).map(block =>
            /^\s{2}/m.test(block) &&
            block.split('\n').every(l => /^\s{2}|:$/.test(l)) ? (
              <pre key={block} className='cli-text'>
                {block}
              </pre>
            ) : (
              <p key={block}>
                <Words text={block} page={page} />
              </p>
            )
          )}
        </div>
      ) : null}
      {command.flags.length ? (
        <>
          <p className='api-label'>
            {command.name === 'drawsmith'
              ? 'Flags every command takes'
              : 'Flags'}
          </p>
          <ul className='api-members'>
            {command.flags.map(flag => (
              <li
                key={flag.id}
                id={flag.id}
                className='api-member'
                data-flag={flag.flags}
              >
                <div className='api-member-head'>
                  <code className='api-name'>{flag.flags}</code>
                </div>
                <p className='api-about'>
                  {flag.about.split('\n').map(line => (
                    <span key={line} className='cli-line'>
                      <Words text={line} page={page} />
                    </span>
                  ))}
                </p>
              </li>
            ))}
          </ul>
        </>
      ) : null}
      {command.after ? <pre className='cli-text'>{command.after}</pre> : null}
    </section>
  );
}

/** Every command of the command line, from its own help. */
export async function CliReference(): Promise<ReactNode> {
  const commands = referenceModel().cli;
  return (
    <>
      {
        await Promise.all(
          commands.map(command => (
            <CliEntry key={command.id} command={command} />
          ))
        )
      }
    </>
  );
}

/* ------------------------------------------- old addresses forwarded */

/**
 * Where the anchors of a page that moved into the reference now land, by
 * the old anchor: a link from elsewhere to `#api-diagramprops` on the old
 * page arrives at `DiagramProps` on the new one. `entries` are the entry
 * points whose names the old page listed, `props` its tables of props by
 * their id with the type each listed (their rows were
 * `prop-<id>-<field>`), and `more` maps any other old anchor to a name or
 * an address.
 */
export function oldReferenceAnchors({
  entries,
  more = {},
  props = {},
}: OldReferenceAnchors): Record<string, string> {
  const map: Record<string, string> = {};
  for (const pkg of referenceModel().packages)
    for (const page of pkg.pages)
      for (const group of page.groups)
        for (const item of group.items) {
          if (item.passedOn || !entries.includes(item.entry)) continue;
          const href = `${page.address}#${item.name}`;
          const lower = item.name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
          map[`api-${lower}`] ??= href;
          map[`hook-${lower}`] ??= href;
          const fields = [
            ...(item.doc?.fields ?? []),
            ...(item.kind === 'component'
              ? (item.doc?.params[0]?.open ?? [])
              : []),
          ];
          for (const f of fields.filter(f => f.name))
            map[
              `api-${lower}-${f.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`
            ] ??= `${page.address}#${item.name}.${f.name}`;
        }
  for (const [id, type] of Object.entries(props))
    for (const pkg of referenceModel().packages)
      for (const page of pkg.pages)
        for (const group of page.groups)
          for (const item of group.items)
            if (item.name === type && !item.passedOn) {
              map[`props-${id}`] ??= `${page.address}#${item.name}`;
              for (const f of (item.doc?.fields ?? []).filter(f => f.name))
                map[
                  `prop-${id}-${f.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`
                ] ??= `${page.address}#${item.name}.${f.name}`;
            }
  for (const [id, to] of Object.entries(more)) {
    if (to.startsWith('/')) map[id] = to;
    else {
      const found = Object.entries(map).find(
        ([key]) => key === `api-${to.toLowerCase()}`
      );
      if (found) map[id] = found[1];
    }
  }
  return map;
}
