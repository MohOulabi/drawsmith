import {
  applyLinks,
  type HastElement,
  type HastNode,
  linesOf,
  linkSpots,
  namesOf,
  textOf,
} from './code-links';
import { linkFor } from './reference/names';
import { pageNames } from './reference/page-names';
import { pageOf } from './remark-code-links';

/*
 * A fence on a page gets what a shown file gets: each name it imports
 * from the library, and each prop written on such a component, links to
 * its reference entry, and the block lists them under it. Runs after the
 * code is coloured.
 */

function isElement(node: HastNode): node is HastElement {
  return node.type === 'element';
}

/** Links the names in every coloured code block of a page. */
export function rehypeCodeNames() {
  return (tree: HastElement, file: { path?: string; value?: unknown }) => {
    const page = pageOf(file.path);
    // A member named alone links only to an owner the page has in view.
    const near = pageNames(String(file.value ?? ''));
    const walk = (node: HastNode): void => {
      if (!isElement(node)) return;
      if (node.tagName === 'pre') {
        const code = node.children.find(
          (c): c is HastElement => isElement(c) && c.tagName === 'code'
        );
        if (!code) return;
        const text = linesOf(code).map(textOf).join('\n');
        const spots = linkSpots(text, name => {
          const href = linkFor(name, page, near);
          return href && href !== page ? href : undefined;
        });
        applyLinks(code, spots);
        if (spots.length)
          node.properties.dataNames = JSON.stringify(namesOf(spots));
        return;
      }
      for (const child of node.children) walk(child);
    };
    walk(tree);
  };
}
