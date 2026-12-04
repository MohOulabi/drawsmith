/* Two repairs to what a page includes whole from the repository (its
   COMPATIBILITY.md), made as the site reads it, so the file stays as the
   repository keeps it. */

import { replaceSource } from 'fumadocs-core/mdx-plugins/stringifier';

/** The file a pass works on, as the framework's stringifier takes it. */
type VFile = Parameters<typeof replaceSource>[0];

interface Node {
  type: string;
  depth?: number;
  value?: string;
  name?: string;
  attributes?: unknown[];
  children?: Node[];
}

/**
 * A page's title is its front matter's, set by the page itself. A file
 * included whole starts with a title of its own, which would be a second
 * one, so the first top-level heading of a page's body is taken out.
 */
export function remarkPageTitle() {
  // Depth first, since an included file's content sits inside the element
  // that included it.
  return (tree: Node, file: VFile) => {
    const drop = (node: Node): boolean => {
      const children = node.children ?? [];
      const at = children.findIndex(
        child => child.type === 'heading' && child.depth === 1
      );
      const heading = children[at];
      if (heading) {
        children.splice(at, 1);
        // Out of the page's Markdown too, which is sliced from the source.
        replaceSource(file, heading as never, '');
        return true;
      }
      return children.some(drop);
    };
    drop(tree);
  };
}

function isEmpty(node: Node): boolean {
  return (node.children ?? []).every(
    child => child.type === 'text' && !child.value?.trim()
  );
}

/**
 * A table whose head leaves a column unnamed (COMPATIBILITY.md's lists
 * leave the column that says whether a list may grow unnamed) gets the
 * name read out, not shown, so a screen reader names every column.
 */
export function remarkNamedColumns() {
  const visit = (node: Node) => {
    if (node.type === 'table') {
      const head = node.children?.[0];
      for (const cell of head?.children ?? [])
        if (isEmpty(cell))
          cell.children = [
            {
              type: 'mdxJsxTextElement',
              name: 'span',
              attributes: [
                {
                  type: 'mdxJsxAttribute',
                  name: 'className',
                  value: 'sr-only',
                },
              ],
              children: [{ type: 'text', value: 'Whether it may grow' }],
            },
          ];
      return;
    }
    for (const child of node.children ?? []) visit(child);
  };
  return visit;
}
