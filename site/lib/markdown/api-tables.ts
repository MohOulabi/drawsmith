import { linkFor } from '~/lib/reference/names';
import type { Member, UnionMember } from '~/lib/reference/type-doc';
import { plainly } from '~/lib/reference/words';
import { markdownHref } from './address';
import { fence } from './fence';

/*
 * The pieces the API's Markdown is made of, shared by the guides'
 * signatures and entries and by the reference pages: a comment's words
 * with its code names linked, a comment's paragraphs, and members as
 * tables of name, type, whether required, default and what each is.
 */

/** Markdown as a block, apart from what is around it. */
export function block(text: string): string {
  const inner = text.trim();
  return inner ? `\n\n${inner}\n\n` : '';
}

/** A comment's words in Markdown, each code name with an entry a link to
 *  it, as the page links it. */
export function words(text: string, page: string): string {
  return plainly(text).replace(/`([^`]+)`/g, (whole, code: string) => {
    const href = linkFor(code, page);
    return href ? `[${whole}](${markdownHref(href)})` : whole;
  });
}

/** A comment of several paragraphs, its indented lines (an example in the
 *  comment) as a block of code. */
export function comment(text: string, page: string): string {
  return text
    .split(/\n\s*\n/)
    .filter(b => b.trim())
    .map(part => {
      const lines = part.split('\n');
      if (lines.every(l => /^ {2}/.test(l) || !l.trim()))
        return fence(
          lines.map(l => l.slice(2)).join('\n'),
          'tsx',
          'from the comment'
        );
      if (lines.every(l => /^\s*- /.test(l) || /^\s{2,}\S/.test(l)))
        return lines
          .join('\n')
          .split(/\n(?=\s*- )/)
          .map(item => `- ${words(item.replace(/^\s*- /, ''), page)}`)
          .join('\n');
      return words(part, page);
    })
    .join('\n\n');
}

/** Text for a table cell: one line, its bars escaped. */
export function cell(text: string): string {
  return text.replace(/\s+/g, ' ').replace(/\|/g, '\\|').trim();
}

/** A type for a table cell, as code. */
export function typeCell(type: string): string {
  const flat = type.replace(/\s+/g, ' ').trim();
  const ticks = flat.includes('`') ? '``' : '`';
  return cell(`${ticks}${flat}${ticks}`);
}

/** What a union's members mean, in one sentence or a list of them. */
export function unionWords(
  members: readonly UnionMember[],
  about: string,
  page: string
): string {
  const flat = (t: string) => t.replace(/\s+/g, ' ').trim();
  if (
    !members.some(m => m.about) ||
    members.every(m => flat(about).includes(flat(m.about)))
  )
    return `One of ${members.map(m => `\`${m.value}\``).join(', ')}.`;
  return members
    .map(m => `\`${m.value}\`${m.about ? `: ${words(m.about, page)}` : ''}`)
    .join(' ');
}

/** The table of a list of members, then the tables of what each holds
 *  (an object's fields, a callback's parameters). */
export function memberTables(members: readonly Member[], page: string): string {
  const rows = members.map(m => {
    const what = [
      m.about ? words(m.about, page) : '',
      m.union ? unionWords(m.union, m.about, page) : '',
      m.from ? `From \`${m.from}\`.` : '',
    ]
      .filter(Boolean)
      .join(' ');
    return `| \`${m.name}\` | ${typeCell(m.type)} | ${m.optional ? 'no' : 'yes'} | ${m.default ? `\`${cell(m.default)}\`` : ''} | ${cell(what)} |`;
  });
  const table = [
    '| Name | Type | Required | Default | What it is |',
    '| --- | --- | --- | --- | --- |',
    ...rows,
  ].join('\n');
  const nested = members.flatMap(m => {
    const inner = m.call?.params ?? m.open;
    if (!inner?.length) return [];
    const title = m.call
      ? `The parameters of \`${m.name}\`, which returns \`${m.call.returns}\``
      : `The fields of \`${m.openName ?? m.type}\`, in \`${m.name}\``;
    return [`**${title}:**\n\n${memberTables(inner, page)}`];
  });
  return [table, ...nested].join('\n\n');
}
