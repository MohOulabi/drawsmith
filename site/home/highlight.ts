// Code on the home page, coloured by Shiki in the site's two code themes
// and its own Mermaid grammar, as every code block of the docs is. Code
// that is known when the site is built is coloured then; code that changes
// on the page (a reply as it arrives, a document as it is edited) is
// coloured in the browser by the same function, with a highlighter that
// loads only JSON and Mermaid, and only once the page needs it.

import type { HighlighterCore, LanguageInput } from 'shiki/core';
import { CODE_TIME_LIMIT, GALLEY_CODE, LAMPBLACK_CODE } from '~/lib/code-theme';
import { MERMAID_GRAMMAR } from '~/lib/mermaid-grammar';

/** The languages the home page shows code in. */
export type CodeLang =
  | 'tsx'
  | 'sh'
  | 'json'
  | 'mermaid'
  | 'xml'
  | 'text'
  /** A chat reply: prose, then Mermaid in a fence, the prose and the
   *  fence's marks plain. */
  | 'reply';

/** The languages a highlighter loads grammars for. */
type Grammar = Exclude<CodeLang, 'text' | 'reply'>;

/** One run of code: its text, the index of its colours in
 *  `TOKEN_COLOURS`, and 1 when it is set in italic. Plain text has no
 *  colours. */
export type Tok = [text: string, colour?: number, italic?: 1];

/** Every colour a run of code may take, as its light and dark pair: the
 *  two code themes' rules, in their order. A run names its pair by index,
 *  which keeps the coloured code short in the page. */
export const TOKEN_COLOURS: readonly (readonly [string, string])[] = (() => {
  const colours = (t: typeof GALLEY_CODE) =>
    (t.settings ?? []).map(r => r.settings?.foreground?.toLowerCase() ?? '');
  const light = colours(GALLEY_CODE);
  const dark = colours(LAMPBLACK_CODE);
  const pairs: [string, string][] = [];
  light.forEach((l, i) => {
    const d = dark[i] ?? '';
    if (l && d && !pairs.some(p => p[0] === l && p[1] === d))
      pairs.push([l, d]);
  });
  return pairs;
})();

/** The stylesheet that colours runs by their index, for `selector` (the
 *  code's root) in light and in dark. */
export function tokenCss(scope: string): string {
  return TOKEN_COLOURS.map(
    ([l, d], i) =>
      `${scope} .code .tk${i}{color:${l}}:where(.dark) ${scope} .code .tk${i},${scope} [data-theme=dark] .code .tk${i}{color:${d}}`
  ).join('');
}

/** Code as lines of runs. */
export type CodeLines = Tok[][];

const GRAMMARS: Record<Grammar, () => LanguageInput> = {
  tsx: () => import('shiki/langs/tsx.mjs'),
  sh: () => import('shiki/langs/shellscript.mjs'),
  json: () => import('shiki/langs/json.mjs'),
  mermaid: () => MERMAID_GRAMMAR,
  xml: () => import('shiki/langs/xml.mjs'),
};

const LANG_NAMES: Record<Grammar, string> = {
  tsx: 'tsx',
  sh: 'shellscript',
  json: 'json',
  mermaid: 'mermaid',
  xml: 'xml',
};

const MADE = new Map<string, Promise<HighlighterCore>>();

/** A highlighter for the languages given, made once for each set. */
export function highlighterFor(
  langs: readonly Grammar[]
): Promise<HighlighterCore> {
  const key = [...langs].sort().join(' ');
  let made = MADE.get(key);
  if (!made) {
    made = (async () => {
      const [{ createHighlighterCore }, { createJavaScriptRegexEngine }] =
        await Promise.all([
          import('shiki/core'),
          import('shiki/engine/javascript'),
        ]);
      return createHighlighterCore({
        themes: [GALLEY_CODE, LAMPBLACK_CODE],
        langs: langs.map(lang => GRAMMARS[lang]()),
        engine: createJavaScriptRegexEngine(),
      });
    })();
    MADE.set(key, made);
  }
  return made;
}

/** Text with no colours, a line at a time. */
export function plainLines(text: string): CodeLines {
  return text.split('\n').map(line => (line ? [[line]] : []));
}

/** Code coloured by a highlighter that holds its language. */
export function tokensOf(
  highlighter: HighlighterCore,
  text: string,
  lang: CodeLang
): CodeLines {
  if (lang === 'text') return plainLines(text);
  if (lang === 'reply') {
    const lines = text.split('\n');
    const open = lines.findIndex(l => l.startsWith('```'));
    if (open < 0) return plainLines(text);
    const rest = lines.slice(open + 1);
    const close = rest.findIndex(l => l.startsWith('```'));
    const inner = close < 0 ? rest : rest.slice(0, close);
    return [
      ...plainLines(lines.slice(0, open + 1).join('\n')),
      ...(inner.length
        ? tokensOf(highlighter, inner.join('\n'), 'mermaid')
        : []),
      ...(close < 0 ? [] : plainLines(rest.slice(close).join('\n'))),
    ];
  }
  const { tokens } = highlighter.codeToTokens(text, {
    lang: LANG_NAMES[lang],
    themes: { light: 'galley', dark: 'lampblack' },
    defaultColor: false,
    tokenizeTimeLimit: CODE_TIME_LIMIT,
  });
  return tokens.map(line =>
    line.map(token => {
      const style = (token.htmlStyle ?? {}) as Record<string, string>;
      const light = style['--shiki-light']?.toLowerCase();
      const dark = style['--shiki-dark']?.toLowerCase();
      const italic = style['--shiki-light-font-style'] === 'italic';
      const colour = TOKEN_COLOURS.findIndex(
        p => p[0] === light && p[1] === dark
      );
      const run: Tok = [token.content];
      if (colour >= 0) run.push(colour);
      if (italic) {
        if (run.length === 1) run.push(undefined);
        run.push(1);
      }
      return run;
    })
  );
}

/** The first `length` characters of coloured code, counting each line's
 *  end as one: what a reply that is still arriving shows, coloured as the
 *  whole reply is. */
export function sliceLines(lines: CodeLines, length: number): CodeLines {
  const out: CodeLines = [];
  let left = length;
  for (let i = 0; i < lines.length; i++) {
    if (i > 0) {
      if (left <= 0) break;
      left -= 1;
    }
    const kept: Tok[] = [];
    for (const run of lines[i] ?? []) {
      if (left <= 0) break;
      const text = run[0].slice(0, left);
      left -= text.length;
      kept.push(
        text.length === run[0].length ? run : ([text, ...run.slice(1)] as Tok)
      );
    }
    out.push(kept);
  }
  return out;
}

/** The text of coloured code. */
export function textOf(lines: CodeLines): string {
  return lines.map(line => line.map(run => run[0]).join('')).join('\n');
}
