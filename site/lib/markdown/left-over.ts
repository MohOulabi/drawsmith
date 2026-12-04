import { SITE_URL_TOKEN } from '../remark-site-url';

/* What the site's own notation looks like, so a page's Markdown can be
   held to holding none of it. The build and the site's check both ask. */

const LEFT_OVER = [
  { what: 'a component', pattern: /^<[A-Z][\w.]*[\s/>]/m },
  { what: 'the site notation', pattern: /\[!(?:code|mark|note)\b/ },
  { what: 'the site address token', pattern: new RegExp(SITE_URL_TOKEN) },
];

/** Markdown with its fenced blocks taken out. */
export function outsideCode(markdown: string): string {
  return markdown.replace(/^(`{3,}|~{3,})[^\n]*\n[\s\S]*?\n\1[ \t]*$/gm, '');
}

/** Problems with a page's Markdown: anything of the site's own that a
 *  reader of plain Markdown could not read, outside code. */
export function leftOver(markdown: string): string[] {
  const prose = outsideCode(markdown);
  return LEFT_OVER.filter(l => l.pattern.test(prose)).map(l => l.what);
}
