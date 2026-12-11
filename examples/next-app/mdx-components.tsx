import type { MDXComponents } from 'mdx/types';

// Next.js asks for this file before it builds any Markdown page.
export function useMDXComponents(components: MDXComponents): MDXComponents {
  return components;
}
