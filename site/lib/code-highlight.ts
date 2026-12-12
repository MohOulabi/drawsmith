import {
  type RehypeCodeOptions,
  rehypeCodeDefaultOptions,
} from 'fumadocs-core/mdx-plugins/rehype-code';
import type { BundledLanguage, ShikiTransformer } from 'shiki';
import { CODE_THEMES, CODE_TIME_LIMIT } from './code-theme';
import { MERMAID_GRAMMAR } from './mermaid-grammar';

/** The languages the docs show, loaded once for every page, beside the
 *  site's own Mermaid grammar. */
export const CODE_LANGUAGES: BundledLanguage[] = [
  'ts',
  'tsx',
  'js',
  'jsx',
  'json',
  'css',
  'sh',
  'bash',
  'md',
  'mdx',
  'html',
];

/** Fence names that are another language's, as Shiki should read them. */
export const LANGUAGE_ALIASES: Record<string, string> = {
  drawsmith: 'json',
  shell: 'sh',
  console: 'sh',
};

/** Each block says its language, so its head can name it. */
export const MARK_LANGUAGE: ShikiTransformer = {
  name: 'drawsmith-site:language',
  pre(node) {
    node.properties['data-language'] = this.options.lang;
  },
};

/** The transformers every block goes through: Fumadocs' notes that
 *  highlight lines and words (`// [!code highlight]`, which leave the shown
 *  code), and the language mark. */
export const CODE_TRANSFORMERS: ShikiTransformer[] = [
  ...(rehypeCodeDefaultOptions.transformers ?? []),
  MARK_LANGUAGE,
];

/** What every coloured block is given, from a fence or from a file: the
 *  brand's two themes, each mode's colours chosen by the page's stylesheet,
 *  and no time limit. */
export const HIGHLIGHT_OPTIONS = {
  themes: CODE_THEMES,
  defaultColor: false,
  tokenizeTimeLimit: CODE_TIME_LIMIT,
} as const;

/*
 * How every code block on the site is coloured: by Shiki, at build time,
 * in the brand's two code themes, the mode's colours chosen by the page's
 * own stylesheet. A block's language comes from its fence; Drawsmith
 * documents (`drawsmith` fences kept as code) are JSON. Inline code is
 * coloured when it ends in `{:lang}`, as `npm install x{:sh}`.
 */
export const CODE_HIGHLIGHT: RehypeCodeOptions = {
  ...HIGHLIGHT_OPTIONS,
  langs: [...CODE_LANGUAGES, MERMAID_GRAMMAR],
  langAlias: LANGUAGE_ALIASES,
  inline: 'tailing-curly-colon',
  icon: false,
  transformers: CODE_TRANSFORMERS,
};
