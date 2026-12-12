import { relative } from 'node:path';
import { linkFor } from './reference/names';
import { pageNames } from './reference/page-names';

/*
 * A code name in a page's prose (`Diagram`, `renderNode`, `useDiagramScene`)
 * that has a reference entry becomes a link to it, with nothing for the
 * writer to do: the index of names is made from the reference pages
 * themselves, across packages. Code already inside a link or a heading is
 * left as it is.
 */

interface Node {
  type: string;
  value?: string;
  url?: string;
  children?: Node[];
}

/** The address a page's file is served at. */
export function pageOf(path: string | undefined): string | undefined {
  if (!path) return undefined;
  const at = path.indexOf('content/docs/');
  if (at < 0) return undefined;
  return `/docs/${relative('content/docs', path.slice(at))}`
    .replace(/\.mdx$/, '')
    .replace(/\/index$/, '');
}

/** Links inline code to its reference entry. */
export function remarkCodeLinks() {
  return (tree: Node, file: { path?: string; value?: unknown }) => {
    const page = pageOf(file.path);
    // A member named alone links only to an owner the page has in view.
    const near = pageNames(String(file.value ?? ''));
    const walk = (node: Node): void => {
      if (
        node.type === 'link' ||
        node.type === 'heading' ||
        node.type === 'code'
      )
        return;
      const children = node.children;
      if (!children) return;
      for (let i = 0; i < children.length; i++) {
        const child = children[i];
        if (!child) continue;
        if (child.type === 'inlineCode' && child.value) {
          const href = linkFor(child.value, page, near);
          if (href && href !== page)
            children[i] = { type: 'link', url: href, children: [child] };
          continue;
        }
        walk(child);
      }
    };
    walk(tree);
  };
}
