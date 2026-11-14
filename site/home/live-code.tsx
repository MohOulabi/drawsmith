'use client';

import * as React from 'react';
import { Code, type LineMark } from './code';
import {
  type CodeLang,
  type CodeLines,
  highlighterFor,
  plainLines,
  sliceLines,
  textOf,
  tokensOf,
} from './highlight';

/**
 * Code that changes on the page, coloured as it changes. While its text is
 * the start of `known` (lines coloured when the site was built), it is that
 * text cut short, with no highlighter loaded; anything else is coloured in
 * the browser once the highlighter for JSON and Mermaid has loaded, and is
 * shown plain until then.
 */
export function LiveCode({
  text,
  lang,
  known,
  ...rest
}: {
  text: string;
  lang: 'json' | 'mermaid' | 'reply';
  known?: CodeLines;
  label?: string;
  numbered?: boolean;
  marks?: readonly LineMark[];
  caret?: boolean;
  reply?: boolean;
  className?: string;
}): React.JSX.Element {
  const knownText = React.useMemo(() => (known ? textOf(known) : ''), [known]);
  const fromKnown = known && knownText.startsWith(text);
  const [made, setMade] = React.useState<{ text: string; lines: CodeLines }>();
  React.useEffect(() => {
    if (fromKnown) return;
    let live = true;
    void highlighterFor(['json', 'mermaid']).then(h => {
      if (live) setMade({ text, lines: tokensOf(h, text, lang as CodeLang) });
    });
    return () => {
      live = false;
    };
  }, [text, lang, fromKnown]);
  const lines = fromKnown
    ? sliceLines(known, text.length)
    : made?.text === text
      ? made.lines
      : plainLines(text);
  return <Code lines={lines} {...rest} />;
}
