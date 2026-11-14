import type { ReactNode } from 'react';

import { plainly } from './ids';

export { plainly, refId } from './ids';

/** Text with `code` and **bold**, as React. */
export function Words({ text }: { text: string }): ReactNode {
  const out: ReactNode[] = [];
  const parts = plainly(text).split(/(`[^`]*`|\*\*[^*]+\*\*)/);
  // Pieces are keyed by their place in the text, which never changes.
  let place = 0;
  for (const part of parts) {
    place += part.length;
    if (!part) continue;
    if (part.startsWith('`') && part.endsWith('`') && part.length > 1)
      out.push(<code key={place}>{part.slice(1, -1)}</code>);
    else if (part.startsWith('**') && part.endsWith('**'))
      out.push(<b key={place}>{part.slice(2, -2)}</b>);
    else out.push(part);
  }
  return out;
}

/** Text of several paragraphs and lists, as a description in the JSON
 *  Schema holds it, as React. */
export function Paragraphs({ text }: { text: string }): ReactNode {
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
              <Words text={item} />
            </li>
          ))}
        </ul>
      );
    }
    return (
      <p key={block}>
        <Words text={block} />
      </p>
    );
  });
}
