import { getHighlighter, highlight } from 'fumadocs-core/highlight';
import type { ReactNode } from 'react';
import { CodeBlock } from '~/components/code-block';
import { CODE_TRANSFORMERS, LANGUAGE_ALIASES } from './code-highlight';
import { CODE_THEMES, GALLEY_CODE, LAMPBLACK_CODE } from './code-theme';
import { MERMAID_GRAMMAR } from './mermaid-grammar';

/** Code coloured as the site's code blocks are, for a block a component
 *  makes from a file rather than from a fence. */
export async function highlightCode(
  code: string,
  lang: string,
  title?: string
): Promise<ReactNode> {
  // The shared highlighter takes the site's Mermaid grammar before Shiki's
  // own could be loaded for a block.
  await getHighlighter('js', {
    langs: [MERMAID_GRAMMAR],
    themes: [GALLEY_CODE, LAMPBLACK_CODE],
  });
  return highlight(code.replace(/\n$/, ''), {
    lang: LANGUAGE_ALIASES[lang] ?? lang,
    themes: CODE_THEMES,
    defaultColor: false,
    transformers: CODE_TRANSFORMERS,
    components: {
      pre: ({ ref: _ref, ...props }) => (
        <CodeBlock {...props} title={title} language={lang} />
      ),
    },
  });
}
