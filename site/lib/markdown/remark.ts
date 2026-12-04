import { replaceSource } from 'fumadocs-core/mdx-plugins/stringifier';
import { readFile } from '../code-notation';
import { SITE_URL_TOKEN } from '../remark-site-url';
import { SITE } from '../site';
import { markdownHref } from './address';
import { codeBlock } from './fence';

/*
 * Two passes that shape the Markdown version of a page, which the
 * framework slices from the page's own source (`includeProcessedMarkdown`
 * in `source.config.ts`). They change only that Markdown, never the page.
 *
 * - Code fences lose the site's notation and gain its words: the block is
 *   the code as the reader writes it, the site's address filled in, and
 *   what the notation tinted or noted is said after it. The fences are
 *   read first, as written, before other passes turn some of them into
 *   install tabs or drawn diagrams, and their Markdown is set last, so it
 *   is the one that stays.
 * - Links become absolute, a docs page's link its Markdown's, and a code
 *   name the site links to its reference entry is written as that link.
 *   It runs last, after the code names are linked.
 */

/** The file a pass works on, as the framework's stringifier takes it. */
type VFile = Parameters<typeof replaceSource>[0];

interface Node {
  type: string;
  value?: string;
  lang?: string | null;
  meta?: string | null;
  url?: string;
  position?: { start: { offset?: number }; end: { offset?: number } };
  children?: Node[];
}

/** A fence's language as the Markdown names it: install lines are shell. */
function langOf(lang: string | null | undefined): string {
  if (!lang) return '';
  return lang === 'npm' ? 'sh' : lang;
}

function walk(node: Node, visit: (node: Node) => boolean | undefined): void {
  if (visit(node) === false) return;
  for (const child of node.children ?? []) walk(child, visit);
}

/** The fences of a page and their Markdown, kept on the file between
 *  the first pass and the last. */
const FENCES = 'drawsmithMarkdownFences';

/** Writes each fence of a page as its Markdown shows it. */
export function remarkMarkdownCode() {
  return (tree: Node, file: VFile) => {
    const fences: { node: Node; text: string }[] = [];
    walk(tree, node => {
      if (node.type !== 'code' || !node.position) return;
      const lang = langOf(node.lang);
      const title = /title=["']([^"']*)["']/.exec(node.meta ?? '')?.[1];
      const text = (node.value ?? '').replaceAll(SITE_URL_TOKEN, SITE.url);
      const read = readFile(text, lang, title ?? 'a fence');
      fences.push({
        node,
        text: codeBlock({
          code: read.code,
          lang,
          ...(title ? { title } : {}),
          highlighted: [...read.highlighted].sort((a, b) => a - b),
          notes: read.notes,
        }),
      });
      return false;
    });
    file.data[FENCES] = fences;
  };
}

/** Gives each fence its Markdown, after the passes that turn some fences
 *  into install tabs have set their own. The last one set wins. */
function writeFences(file: VFile): void {
  const fences = (file.data[FENCES] ?? []) as { node: Node; text: string }[];
  for (const { node, text } of fences) replaceSource(file, node as never, text);
}

/** A link written in Markdown, its words kept as the page wrote them. */
function linkText(words: string, href: string): string {
  return `[${words}](${markdownHref(href)})`;
}

/** Makes every link of a page's Markdown absolute, and writes its
 *  fences as the first pass read them. */
export function remarkMarkdownLinks() {
  return (tree: Node, file: VFile) => {
    writeFences(file);
    walk(tree, node => {
      if (node.type !== 'link' || !node.url) return;
      const url = node.url;
      if (node.position) {
        // A link the page wrote: its words as written, its address made
        // absolute.
        replaceSource(file, node as never, s =>
          linkText(s.inner(node as never), url)
        );
        return false;
      }
      // A code name the site linked: the code as written, in the link.
      const child = node.children?.[0];
      if (child?.type === 'inlineCode' && child.position)
        replaceSource(file, child as never, s =>
          linkText(s.stringify(child as never), url)
        );
      return false;
    });
  };
}
