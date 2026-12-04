import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import type { ReactNode } from 'react';
import { highlightCode } from '~/lib/highlight';
import { describeData as describe, referenceData } from '~/lib/reference/data';
import { linkFor, namesIn, sectionOf } from '~/lib/reference/names';
import { GUIDE_PARTS, type GuidePart } from '~/lib/reference/standard';
import {
  firstSentence,
  type Member,
  type TypeDoc,
  type UnionMember,
} from '~/lib/reference/type-doc';
import {
  Paragraphs as PlainParagraphs,
  Words as PlainWords,
  refId,
} from '~/lib/reference/words';

/*
 * The API drawn from its published types: a reference entry for each
 * export, a signature with its types opened out for a guide, and type
 * names linked to their entries. Nothing here is written by hand, so a
 * page cannot drift from the code; the meaning comes from the code's own
 * doc comments.
 */

const CONTENT = join(process.cwd(), 'content/docs');

/** A comment's words, its code names linked. */
function Words({ text, page }: { text: string; page: string }) {
  return <PlainWords text={text} link={code => linkFor(code, page)} />;
}

function Paragraphs({ text, page }: { text: string; page: string }) {
  return <PlainParagraphs text={text} link={code => linkFor(code, page)} />;
}

/** The docs section of an entry, so a field named alone in a comment links
 *  to that package's own entry for it. */
export function pageOfEntry(entry: string): string {
  return `/docs/packages/${entry.replace(/^@drawsmith\//, '').replace(/\/(server|internal.*)$/, '')}`;
}

/** A comment as the code writes it: paragraphs and lists, and its lines
 *  indented as code (an example in the comment) as a coloured block. */
async function CommentText({ text, page }: { text: string; page: string }) {
  const blocks = text.split(/\n\s*\n/).filter(b => b.trim());
  const out: ReactNode[] = [];
  for (const block of blocks) {
    const lines = block.split('\n');
    if (lines.every(l => /^ {2}/.test(l) || !l.trim())) {
      const code = lines.map(l => l.slice(2)).join('\n');
      out.push(
        <div key={block}>
          {await highlightCode(code, 'tsx', 'from the comment')}
        </div>
      );
    } else out.push(<Paragraphs key={block} text={block} page={page} />);
  }
  return <div className='api-about'>{out}</div>;
}

/** A type as written, each name of the API in it a link to its entry. */
export function TypeText({ text }: { text: string }) {
  const parts = text.split(/("[^"]*"|'[^']*'|\b[A-Za-z_$][\w$]*\b)/);
  // Each piece is keyed by where it starts in the text, which never moves.
  let at = 0;
  return (
    <code className='api-type'>
      {parts.map(part => {
        const key = at;
        at += part.length;
        const href =
          /^[A-Z]/.test(part) && !/^["']/.test(part)
            ? linkFor(part)
            : undefined;
        return href ? (
          <a key={key} href={href}>
            {part}
          </a>
        ) : (
          part
        );
      })}
    </code>
  );
}

/** Text on one line, for comparing comments. */
function flat(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

/** What each member of a union means. */
function UnionList({
  members,
  about,
  page,
}: {
  members: UnionMember[];
  about: string;
  page: string;
}) {
  // A comment that already says what each member means is not said twice,
  // and members with nothing to say are listed by value.
  if (
    !members.some(m => m.about) ||
    members.every(m => flat(about).includes(flat(m.about)))
  )
    return (
      <p className='api-union-line'>
        One of{' '}
        {members.map((m, i) => (
          <span key={m.value}>
            {i > 0 ? (i === members.length - 1 ? ' or ' : ', ') : null}
            <TypeText text={m.value} />
          </span>
        ))}
        .
      </p>
    );
  return (
    <ul className='api-union'>
      {members.map(m => (
        <li key={m.value}>
          <TypeText text={m.value} />
          {m.about ? (
            <>
              {' '}
              <Words text={m.about} page={page} />
            </>
          ) : null}
        </li>
      ))}
    </ul>
  );
}

/** Lists of more members than this are folded, so a long type does not
 *  become a wall; the reader opens it when wanted. */
const FOLD_ABOVE = 8;

/** Members, each a row: name, type, default, and what it does, with an
 *  object type's fields or a callback's parameters under it. */
function MemberList({
  members,
  anchor,
  depth = 0,
  page,
}: {
  page: string;
  members: Member[];
  /** The id prefix each member's anchor takes, or none. */
  anchor?: string;
  depth?: number;
}) {
  return (
    <ul className='api-members' data-depth={depth}>
      {members.map(m =>
        m.foreign ? (
          <li key='foreign' className='api-member'>
            <p className='api-about'>
              It also takes every field of <code>{m.type}</code>, as React
              documents them.
            </p>
          </li>
        ) : (
          <li
            key={m.name}
            className='api-member'
            id={anchor ? refId(anchor, m.name) : undefined}
          >
            <div className='api-member-head'>
              <code className='api-name'>
                {m.name}
                {m.optional ? '?' : ''}
              </code>
              <TypeText text={m.type} />
              {m.default ? (
                <span className='api-default'>
                  default <code>{m.default}</code>
                </span>
              ) : null}
              {m.from ? (
                <span className='api-from'>
                  from <TypeText text={m.from} />
                </span>
              ) : null}
            </div>
            {m.about ? (
              <p className='api-about'>
                <Words text={m.about} page={page} />
              </p>
            ) : null}
            {m.union ? (
              <UnionList members={m.union} about={m.about} page={page} />
            ) : null}
            <Nested member={m} depth={depth} page={page} />
          </li>
        )
      )}
    </ul>
  );
}

/** An object's fields or a callback's parameters, under its member. */
function Nested({
  member,
  depth,
  page,
}: {
  member: Member;
  depth: number;
  page: string;
}) {
  const inner = member.call?.params ?? member.open;
  if (!inner?.length) return null;
  const title = member.call
    ? `Its parameters, and it returns ${member.call.returns}`
    : `The fields of ${member.openName ?? member.type}`;
  const list = <MemberList members={inner} depth={depth + 1} page={page} />;
  if (inner.length <= FOLD_ABOVE)
    return (
      <div className='api-nested'>
        <p className='api-nested-title'>{title}</p>
        {list}
      </div>
    );
  return (
    <details className='api-nested'>
      <summary>
        {title} ({inner.length})
      </summary>
      {list}
    </details>
  );
}

/** The kind of a name, in words. */
export const KIND: Record<TypeDoc['kind'], string> = {
  component: 'component',
  hook: 'hook',
  function: 'function',
  interface: 'type',
  type: 'type',
  value: 'value',
};

/** What a doc's parameters, fields, members and return value say. */
async function Body({
  doc,
  anchor,
  page,
}: {
  doc: TypeDoc;
  anchor?: string;
  page: string;
}) {
  return (
    <>
      {doc.params.length ? (
        <>
          <p className='api-label'>Parameters</p>
          <MemberList members={doc.params} anchor={anchor} page={page} />
        </>
      ) : null}
      {doc.fields.length ? (
        <>
          <p className='api-label'>
            {doc.kind === 'interface' ? 'Fields' : 'What it holds'}
          </p>
          {doc.fields.length > 3 * FOLD_ABOVE ? (
            <details className='api-fold' open>
              <summary>All {doc.fields.length} fields</summary>
              <MemberList members={doc.fields} anchor={anchor} page={page} />
            </details>
          ) : (
            <MemberList members={doc.fields} anchor={anchor} page={page} />
          )}
        </>
      ) : null}
      {doc.union.length ? (
        <>
          <p className='api-label'>Its members</p>
          <UnionList members={doc.union} about={doc.about} page={page} />
        </>
      ) : null}
      {doc.returns && !/^void$/.test(doc.returns.type) ? (
        <>
          <p className='api-label'>Returns</p>
          <MemberList
            members={[{ ...doc.returns, name: 'returns' }]}
            page={page}
          />
        </>
      ) : null}
    </>
  );
}

/**
 * A function, component, hook or type with its types opened out, for a
 * guide: the signature, each parameter with its type and what it is for,
 * an object parameter's every field, a union's members, and what it
 * returns. `of` is an export (`RenderNode`) or a field of one
 * (`DiagramProps.settle`).
 */
export async function Signature({
  of,
  entry,
}: {
  of: string;
  entry?: string;
}): Promise<ReactNode> {
  const doc = describe(of, entry);
  const page = pageOfEntry(doc.entry);
  const head = of.split('.')[0] ?? of;
  const href = linkFor(head);
  return (
    <div className='api-signature' data-signature={of}>
      {await highlightCode(doc.signature, 'ts', head === of ? of : `${of}`)}
      {doc.about ? <CommentText text={doc.about} page={page} /> : null}
      <Body doc={doc} page={page} />
      {href ? (
        <p className='api-more'>
          <a href={href}>
            The entry for <code>{head}</code> in the reference
          </a>
        </p>
      ) : null}
    </div>
  );
}

/* ------------------------------------------------- reference pages */

/** Every MDX page of a section, with its address and title. */
function sectionPages(section: string): {
  page: string;
  title: string;
  text: string;
}[] {
  const dir = join(CONTENT, section);
  return readdirSync(dir)
    .filter(f => f.endsWith('.mdx'))
    .map(f => {
      const text = readFileSync(join(dir, f), 'utf8');
      return {
        page: `/docs/${relative(CONTENT, join(dir, f))}`
          .replace(/\.mdx$/, '')
          .replace(/\/index$/, ''),
        title: /^title:\s*['"]?(.+?)['"]?\s*$/m.exec(text)?.[1] ?? f,
        text,
      };
    });
}

/** The guides of a section that use a name: in code in their prose, or
 *  in a signature they show. */
export function usedIn(name: string, page: string) {
  const section = sectionOf(page);
  const code = new RegExp(
    `\`<?${name.replace(/\$/g, '\\$')}(?![\\w$])|of=['"]${name}[.'"]`
  );
  return sectionPages(section.replace(/^packages\//, 'packages/')).filter(
    p =>
      p.page !== page &&
      !/<Api(Entries|Index)\b/.test(p.text) &&
      code.test(p.text)
  );
}

/** One reference entry: what it is for, the import line, the signature,
 *  its parameters, fields or members opened out, what it returns, an
 *  example when the page gives one, and the guides that use it. */
async function Entry({
  name,
  entry,
  page,
  example,
}: {
  name: string;
  entry: string;
  page: string;
  example?: ReactNode;
}) {
  const doc = describe(name, entry);
  const id = refId('api', name);
  const isType = doc.kind === 'interface' || doc.kind === 'type';
  const used = usedIn(name, page);
  return (
    <section className='api-entry' id={id} data-api={name}>
      {/* A hook keeps the anchor the hooks lists have always given it. */}
      {doc.kind === 'hook' ? <span id={refId('hook', name)} /> : null}
      <h3>
        <a href={`#${id}`} className='api-title'>
          <code>{name}</code>
        </a>
        <span className='api-kind'>{KIND[doc.kind]}</span>
      </h3>
      {doc.about ? (
        <CommentText text={doc.about} page={page} />
      ) : (
        <p className='api-about'>No comment yet.</p>
      )}
      {
        await highlightCode(
          `import ${isType ? 'type ' : ''}{ ${name} } from '${entry}';\n\n${doc.signature}`,
          'ts',
          entry
        )
      }
      <Body doc={doc} anchor={id} page={page} />
      {example ? (
        <>
          <p className='api-label'>Example</p>
          {example}
        </>
      ) : null}
      {used.length ? (
        <p className='api-used'>
          Used in{' '}
          {used.map((p, i) => (
            <span key={p.page}>
              {i > 0 ? ', ' : null}
              <a href={p.page}>{p.title}</a>
            </span>
          ))}
          .
        </p>
      ) : null}
    </section>
  );
}

/**
 * The reference entries of names exported by `entry`, one after another,
 * under the heading the page writes above them (a group by job). The
 * site's check holds that every public export of an entry has one.
 * `examples` gives an entry an example: a file under `site/examples`,
 * shown whole.
 */
export async function ApiEntries({
  entry,
  names,
  page,
  examples = {},
}: {
  entry: string;
  names: string[];
  /** The page's address, for the guides that link back. */
  page: string;
  examples?: Record<string, string>;
}) {
  const shown = await Promise.all(
    names.map(async name => {
      const file = examples[name];
      const example = file
        ? await highlightCode(
            readFileSync(join(process.cwd(), 'examples', file), 'utf8'),
            file.slice(file.lastIndexOf('.') + 1),
            file
          )
        : undefined;
      return (
        <Entry
          key={name}
          name={name}
          entry={entry}
          page={page}
          example={example}
        />
      );
    })
  );
  return <div className='api-entries'>{shown}</div>;
}

/** The groups of a reference page and their names, read from the page's
 *  own file: each `##` heading and the names of the entries under it. */
export function readGroups(file: string): { title: string; names: string[] }[] {
  const text = readFileSync(file, 'utf8');
  const groups: { title: string; names: string[] }[] = [];
  for (const m of text.matchAll(/^## (.+)$|<ApiEntries\b[\s\S]*?\/>/gm)) {
    if (m[1]) groups.push({ title: m[1], names: [] });
    else groups[groups.length - 1]?.names.push(...namesIn(m[0]));
  }
  return groups.filter(g => g.names.length);
}

/** The list at the top of a reference page that jumps to every entry,
 *  grouped as the page groups them, with each entry's first sentence. */
export function ApiIndex({ page }: { page: string; entry?: string }) {
  const file = join(CONTENT, `${page.replace(/^\/docs\//, '')}.mdx`);
  return (
    <nav className='api-index' aria-label='Every entry on this page'>
      {readGroups(file).map(group => (
        <div key={group.title} className='api-index-group'>
          <p className='api-index-title'>{group.title}</p>
          <ul>
            {group.names.map(name => (
              <li key={name}>
                <a href={`#${refId('api', name)}`}>
                  <code>{name}</code>
                </a>
                <span>
                  <Words
                    text={firstSentence(describe(name).about)}
                    page={page}
                  />
                </span>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </nav>
  );
}

/** The functions an entry's code exports for the package's own other
 *  entries, which its published types leave out: named, so a reader who
 *  meets one knows it is not for hosts. */
export function ApiInternal({ entry }: { entry: string }) {
  const names = referenceData().internal[entry] ?? [];
  if (!names.length) return null;
  return (
    <p className='api-internal'>
      The entry's code also exports, for the package's own other entries and
      left out of its published types:{' '}
      {names.map((name, i) => (
        <span
          key={name}
          id={refId(/^use[A-Z]/.test(name) ? 'hook' : 'internal', name)}
        >
          {i > 0 ? ', ' : null}
          <code>{name}</code>
        </span>
      ))}
      . A host never needs them, and they may change in any release.
    </p>
  );
}

/** Marks where one of a guide's parts starts, for the site's check. The
 *  heading after it is the reader's question; this adds nothing visible. */
export function Part({ of }: { of: GuidePart }) {
  if (!GUIDE_PARTS.some(p => p.id === of))
    throw new Error(`no part of a guide is named ${of}`);
  return <span data-part={of} hidden />;
}
