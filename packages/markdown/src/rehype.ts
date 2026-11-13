// The plugin at the HTML stage: `<pre><code class="language-mermaid">`, as
// remark-rehype writes a fence and as raw HTML may hold one, becomes a
// figure. It runs after other plugins that work on Markdown, and should run
// before a syntax highlighter, which would take the block apart.

import type { Element, ElementContent, Root } from 'hast';
import { visit } from 'unist-util-visit';
import {
  type DiagramLanguage,
  type DrawsmithMarkdownOptions,
  languageOf,
  noteElement,
  type Settings,
  settingsOf,
} from './draw';
import { parseMeta } from './meta';
import { drawPage, type FileLike, type Found } from './page';

function textOf(node: ElementContent): string {
  if (node.type === 'text') return node.value;
  if (node.type === 'element') return node.children.map(textOf).join('');
  return '';
}

function classes(element: Element): string[] {
  const value = element.properties.className;
  if (Array.isArray(value)) return value.map(String);
  return typeof value === 'string' ? String(value).split(/\s+/) : [];
}

/** The language of a `<code>` element, from its `language-*` class. */
function codeLanguage(
  code: Element,
  settings: Settings
): DiagramLanguage | undefined {
  for (const name of classes(code))
    if (name.startsWith('language-')) {
      const language = languageOf(name.slice('language-'.length), settings);
      if (language) return language;
    }
  return undefined;
}

/** The fence's meta string, where remark-rehype or a framework left it. */
function metaOf(code: Element): string | undefined {
  const data = code.data as { meta?: unknown } | undefined;
  if (typeof data?.meta === 'string') return data.meta;
  for (const key of ['metastring', 'dataMeta'])
    if (typeof code.properties[key] === 'string')
      return code.properties[key] as string;
  return undefined;
}

/** The `<code>` a `<pre>` holds and nothing else but white space. */
function onlyCode(pre: Element): Element | undefined {
  let code: Element | undefined;
  for (const child of pre.children) {
    if (child.type === 'text' && child.value.trim() === '') continue;
    if (child.type !== 'element' || child.tagName !== 'code' || code)
      return undefined;
    code = child;
  }
  return code;
}

/**
 * A rehype plugin that draws `<pre><code class="language-mermaid">` and
 * `language-drawsmith` blocks as inline SVG in a `<figure>`, at build time:
 *
 *   rehypePlugins: [[rehypeDrawsmith, { colors: 'page' }]]
 *
 * Use it or `remarkDrawsmith`, not both: whichever runs second finds
 * nothing left to draw. The pipeline must be run asynchronously
 * (`process`, not `processSync`).
 */
export function rehypeDrawsmith(
  options: DrawsmithMarkdownOptions = {}
): (tree: Root, file?: FileLike) => Promise<void> {
  const settings = settingsOf(options);
  return async (tree, file) => {
    const pres: { node: Element; parent: { children: unknown[] } }[] = [];
    const found: Found[] = [];
    visit(tree, 'element', (node, _index, parent) => {
      if (node.tagName !== 'pre' || !parent) return;
      const code = onlyCode(node);
      const language = code && codeLanguage(code, settings);
      if (!code || !language) return;
      const fence = parseMeta(metaOf(code));
      if (fence.nodraw) return 'skip';
      pres.push({ node, parent });
      found.push({
        // remark-rehype ends a fence's text with a line break the fence
        // itself does not hold; without it the block keys the same cache
        // entry and ids as at the Markdown stage.
        block: { source: textOf(code).replace(/\n$/, ''), language, fence },
        place: node.position,
      });
      return 'skip';
    });
    if (found.length === 0) return;
    const outcomes = await drawPage(found, settings, file);
    outcomes.forEach((outcome, i) => {
      const { node, parent } = pres[i] as {
        node: Element;
        parent: { children: unknown[] };
      };
      const children = parent.children;
      const at = children.indexOf(node);
      if (at === -1) return;
      if ('figure' in outcome) children.splice(at, 1, outcome.figure);
      else if (settings.failure === 'note')
        children.splice(
          at,
          0,
          noteElement(outcome.failed, settings),
          // A line break between the note and the code, as remark-rehype
          // writes between blocks.
          { type: 'text', value: '\n' }
        );
    });
  };
}
