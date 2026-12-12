// A value as indented JSON, its keys, strings, numbers and words each in
// their own colour.

import type * as React from 'react';

const TOKEN =
  /("(?:\\.|[^"\\])*")(\s*:)?|\b(true|false|null)\b|(-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)/g;

/** `value` split into spans by what each piece of its JSON is. */
export function JsonView({
  value,
  label,
}: {
  value: unknown;
  label: string;
}): React.JSX.Element {
  const text =
    value === undefined ? 'nothing' : (JSON.stringify(value, null, 2) ?? '');
  const parts: React.ReactNode[] = [];
  let last = 0;
  for (const m of text.matchAll(TOKEN)) {
    const at = m.index ?? 0;
    if (at > last) parts.push(text.slice(last, at));
    const kind = m[1] ? (m[2] ? 'key' : 'string') : m[3] ? 'word' : 'number';
    parts.push(
      <span key={at} className={`json-${kind}`}>
        {m[1] ?? m[0]}
      </span>
    );
    if (m[2]) parts.push(m[2]);
    last = at + m[0].length;
  }
  parts.push(text.slice(last));
  return (
    // biome-ignore lint/a11y/noNoninteractiveTabindex: a block of code that scrolls must be reachable by keys
    <pre className='json' title={label} tabIndex={0}>
      <code>{parts}</code>
    </pre>
  );
}
