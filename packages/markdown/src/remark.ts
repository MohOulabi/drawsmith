// The plugin at the Markdown stage: fenced code blocks become figures
// before the tree is turned into HTML. The figure is an mdast node that
// carries its hast in `data.hName`, `data.hProperties` and `data.hChildren`,
// which remark-rehype (and MDX, which uses it) turns into exactly that
// element, so it needs no raw HTML and works where raw HTML is not allowed.

import type { Element, ElementContent, Properties } from 'hast';
import type { Code, Data, Paragraph, Parent, Root, RootContent } from 'mdast';
import { visit } from 'unist-util-visit';
import {
  type DrawsmithMarkdownOptions,
  languageOf,
  noteParts,
  type Settings,
  settingsOf,
} from './draw';
import { parseMeta } from './meta';
import { drawPage, type FileLike, type Found } from './page';

/** The data of a drawn figure in mdast: the hast element it becomes. */
export interface DrawsmithFigureData extends Data {
  hName: 'figure';
  hProperties: Properties;
  hChildren: ElementContent[];
}

/** A drawn diagram in mdast, as `remarkDrawsmith` leaves it. */
export interface DrawsmithFigure {
  type: 'drawsmithFigure';
  data: DrawsmithFigureData;
}

declare module 'mdast' {
  interface RootContentMap {
    drawsmithFigure: DrawsmithFigure;
  }
  interface BlockContentMap {
    drawsmithFigure: DrawsmithFigure;
  }
}

function figureNode(figure: Element): DrawsmithFigure {
  return {
    type: 'drawsmithFigure',
    data: {
      hName: 'figure',
      hProperties: figure.properties,
      hChildren: figure.children,
    },
  };
}

function noteNode(
  failed: Parameters<typeof noteParts>[0],
  settings: Settings
): Paragraph {
  const parts = noteParts(failed);
  const children: Paragraph['children'] = [
    { type: 'text', value: parts.before },
  ];
  if (parts.code !== undefined)
    children.push({ type: 'inlineCode', value: parts.code });
  if (parts.after) children.push({ type: 'text', value: parts.after });
  return {
    type: 'paragraph',
    data: { hProperties: { className: [`${settings.className}-note`] } },
    children,
  } as Paragraph;
}

/**
 * A remark plugin that draws fenced `mermaid` and `drawsmith` code blocks
 * as inline SVG in a `<figure>`, at build time:
 *
 *   unified().use(remarkParse).use(remarkDrawsmith).use(remarkRehype)
 *
 * Use it or `rehypeDrawsmith`, not both: whichever runs second finds
 * nothing left to draw. The pipeline must be run asynchronously
 * (`process`, not `processSync`).
 */
export function remarkDrawsmith(
  options: DrawsmithMarkdownOptions = {}
): (tree: Root, file?: FileLike) => Promise<void> {
  const settings = settingsOf(options);
  return async (tree, file) => {
    const nodes: { node: Code; parent: Parent }[] = [];
    const found: Found[] = [];
    visit(tree, 'code', (node, _index, parent) => {
      const language = languageOf(node.lang, settings);
      if (!language || !parent) return;
      const fence = parseMeta(node.meta);
      if (fence.nodraw) return;
      nodes.push({ node, parent });
      found.push({
        block: { source: node.value, language, fence },
        place: node.position,
      });
    });
    if (found.length === 0) return;
    const outcomes = await drawPage(found, settings, file);
    outcomes.forEach((outcome, i) => {
      const { node, parent } = nodes[i] as { node: Code; parent: Parent };
      const at = parent.children.indexOf(node as RootContent);
      if (at === -1) return;
      if ('figure' in outcome)
        parent.children.splice(at, 1, figureNode(outcome.figure));
      else if (settings.failure === 'note')
        parent.children.splice(at, 0, noteNode(outcome.failed, settings));
    });
  };
}
