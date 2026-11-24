import type { ReactNode } from 'react';

import { plainly } from './ids';

export { plainly, refId } from './ids';

/** Where a code name links to, if anywhere. */
export type LinkName = (code: string) => string | undefined;

/** Text with `code` and **bold**, as React, each code name that `link`
 *  knows made a link to its entry. */
export function Words({
  text,
  link,
}: {
  text: string;
  link?: LinkName | undefined;
}): ReactNode {
  const out: ReactNode[] = [];
  const parts = plainly(text).split(/(`[^`]*`|\*\*[^*]+\*\*)/);
  // Pieces are keyed by their place in the text, which never changes.
  let place = 0;
  for (const part of parts) {
    place += part.length;
    if (!part) continue;
    if (part.startsWith('`') && part.endsWith('`') && part.length > 1) {
      const code = part.slice(1, -1);
      const href = link?.(code);
      out.push(
        href ? (
          <a key={place} href={href}>
            <code>{code}</code>
          </a>
        ) : (
          <code key={place}>{code}</code>
        )
      );
    } else if (part.startsWith('**') && part.endsWith('**'))
      out.push(<b key={place}>{part.slice(2, -2)}</b>);
    else out.push(part);
  }
  return out;
}

/** Text of several paragraphs and lists, as a description in the JSON
 *  Schema holds it, as React. */
export function Paragraphs({
  text,
  link,
}: {
  text: string;
  link?: LinkName | undefined;
}): ReactNode {
  const blocks = text.split(/\n\s*\n/).filter(b => b.trim());
  return blocks.map(block => {
    const lines = block.split('\n');
    if (lines.every(l => /^\s*- /.test(l) || /^\s{2,}\S/.test(l))) {
      const items: string[] = [];
      for (const line of lines)
        if (/^\s*- /.test(line)) items.push(line.replace(/^\s*- /, ''));
        else items[items.length - 1] += ` ${line.trim()}`;
      return (
        <ul key={block}>
          {items.map(item => (
            <li key={item}>
              <Words text={item} link={link} />
            </li>
          ))}
        </ul>
      );
    }
    return (
      <p key={block}>
        <Words text={block} link={link} />
      </p>
    );
  });
}
