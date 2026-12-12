import type * as React from 'react';
import type { CodeLines } from './highlight';

/** A line's mark: changed by a person, or none. */
export type LineMark = 'hand' | undefined;

/**
 * Code, coloured, as the home page sets it: always left to right, each run
 * in its colour for the page's mode (the site's two code themes), with line
 * numbers, a person's changes marked, and a caret after text that is still
 * arriving. It draws lines it is given and colours nothing itself, so it
 * renders the same on the server and in the browser.
 */
export function Code({
  lines,
  label,
  numbered = false,
  firstNumber = 1,
  marks,
  caret = false,
  reply = false,
  scrolls = false,
  className,
}: {
  lines: CodeLines;
  /** What the code is, for a reader who cannot see it as code. */
  label?: string;
  /** Number the lines that are code (in a reply, those in its fence). */
  numbered?: boolean;
  firstNumber?: number;
  /** Marks by line index, from 0. */
  marks?: readonly LineMark[];
  /** Draw a caret after the last character, for text still arriving. */
  caret?: boolean;
  /** The text is a chat reply: prose, then the code in a fence. */
  reply?: boolean;
  /** The code is kept to a height and scrolls inside it, so the keys
   *  can reach it. */
  scrolls?: boolean;
  className?: string;
}): React.JSX.Element {
  let number = firstNumber;
  // A reply's code is the part inside its fence; other code is all code.
  let inFence = !reply;
  let seenFence = false;
  return (
    <pre
      className={`code${className ? ` ${className}` : ''}`}
      dir='ltr'
      {...(label ? { 'aria-label': label } : {})}
      {...(scrolls ? { tabIndex: 0 } : {})}
    >
      <code>
        {lines.map((runs, index) => {
          const raw = runs.map(r => r[0]).join('');
          const fence = /^\s*```/.test(raw);
          if (fence) inFence = !inFence;
          const counted = numbered && inFence && !fence;
          // In a reply, what comes before the fence is the model's prose.
          const prose = reply && !inFence && !fence && !seenFence;
          if (fence) seenFence = true;
          const last = index === lines.length - 1;
          return (
            <span
              // Lines are a fixed list for each text.
              // biome-ignore lint/suspicious/noArrayIndexKey: see above
              key={index}
              className={prose ? 'line prose' : 'line'}
              {...(prose ? { dir: 'auto' } : {})}
              data-mark={marks?.[index]}
            >
              {numbered ? (
                <span className='ln' aria-hidden='true'>
                  {counted ? number++ : ''}
                </span>
              ) : null}
              {runs.map(([text, colour, italic], i) =>
                colour !== undefined ? (
                  <span
                    // biome-ignore lint/suspicious/noArrayIndexKey: runs of one line
                    key={i}
                    className={`tk${colour}`}
                    data-italic={italic ? '' : undefined}
                  >
                    {text}
                  </span>
                ) : (
                  // biome-ignore lint/suspicious/noArrayIndexKey: runs of one line
                  <span key={i}>{text}</span>
                )
              )}
              {caret && last ? (
                <span className='caret' aria-hidden='true' />
              ) : null}
            </span>
          );
        })}
      </code>
    </pre>
  );
}

/**
 * Prose with `names in backticks` set as code, so copy can name a
 * function or a package as a developer writes it.
 */
export function Words({ text }: { text: string }): React.JSX.Element {
  const parts = text.split('`');
  return (
    <>
      {parts.map((part, i) =>
        i % 2 === 1 ? (
          // biome-ignore lint/suspicious/noArrayIndexKey: parts of one text
          <code key={i} className='inline' dir='ltr'>
            {part}
          </code>
        ) : (
          // biome-ignore lint/suspicious/noArrayIndexKey: parts of one text
          <span key={i}>{part}</span>
        )
      )}
    </>
  );
}
