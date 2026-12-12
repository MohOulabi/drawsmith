import { getHighlighter, highlight } from 'fumadocs-core/highlight';
import type { ReactNode } from 'react';
import type { ShikiTransformer } from 'shiki';
import { CodeBlock } from '~/components/code-block';
import { NoteMarker } from '~/components/code-notes';
import {
  CODE_LANGUAGES,
  HIGHLIGHT_OPTIONS,
  LANGUAGE_ALIASES,
  MARK_LANGUAGE,
} from './code-highlight';
import {
  applyLinks,
  type HastElement,
  type HastNode,
  hasClass,
  linkSpots,
  namesOf,
} from './code-links';
import {
  type ImportRun,
  importFold,
  type ReadNotation,
  readFile,
} from './code-notation';
import { GALLEY_CODE, LAMPBLACK_CODE } from './code-theme';
import type { FileTagName } from './example-files';
import { MERMAID_GRAMMAR } from './mermaid-grammar';
import { linkFor } from './reference/names';

export { readFile } from './code-notation';

/** What a shown file may say about itself, beside its name. */
export interface FileOptions {
  /** "new", "changed" or "add these lines", in the head of its block. */
  tag?: FileTagName | undefined;
  /** What the reader puts in place of this file ("your database"). */
  standIn?: string | undefined;
  /** The notation already read, for an excerpt of a file. */
  read?: ReadNotation;
  /** Never fold, for an excerpt. */
  noFold?: boolean;
}

/**
 * The site's own pass over a file's lines: tints and numbers the lines
 * the notation marks, puts each note's marker on its line, links the
 * names of the API, and folds the imports at the top when `fold` says.
 */
function fileTransformer(
  read: ReadNotation,
  fold: ImportRun | undefined
): ShikiTransformer {
  const notes = new Map<number, ReadNotation['notes'][number][]>();
  for (const note of read.notes)
    notes.set(note.line, [...(notes.get(note.line) ?? []), note]);
  return {
    name: 'drawsmith-site:file',
    line(node, line) {
      node.properties['data-line'] = line;
      if (read.highlighted.has(line)) this.addClassToHast(node, 'highlighted');
      if (read.added.has(line)) this.addClassToHast(node, ['diff', 'add']);
      if (read.removed.has(line)) this.addClassToHast(node, ['diff', 'remove']);
      for (const note of [...(notes.get(line) ?? [])].reverse())
        node.children.unshift({
          type: 'element',
          tagName: 'button',
          properties: { dataNote: note.n, dataNoteText: note.text },
          children: [],
        });
    },
    code(node) {
      const code = node as unknown as HastElement;
      applyLinks(
        code,
        linkSpots(read.code, name => linkFor(name))
      );
      if (!fold) return;
      // The folded lines go inside a disclosure, with the line breaks
      // between them, which its lines no longer need.
      const kids = code.children;
      const lineAt = (n: number) =>
        kids.findIndex(
          k =>
            hasClass(k, 'line') &&
            (k as HastElement).properties['data-line'] === n
        );
      const from = lineAt(fold.first);
      const to = lineAt(fold.last);
      if (from < 0 || to < 0) return;
      const inside = kids
        .slice(from, to + 1)
        .filter((k: HastNode) => k.type === 'element');
      const details: HastElement = {
        type: 'element',
        tagName: 'details',
        properties: {
          className: ['code-fold'],
          'data-lines': `${fold.first}-${fold.last}`,
        },
        children: [
          {
            type: 'element',
            tagName: 'summary',
            properties: { className: ['code-fold-head'] },
            children: [{ type: 'text', value: `${fold.count} imports` }],
          },
          ...inside,
        ],
      };
      kids.splice(from, to - from + 1, details);
    },
  };
}

/** Every language and theme the site colours with, in the shared
 *  highlighter before a block is coloured, so no block waits on a grammar of
 *  its own. Asked before every block, since the highlighter Fumadocs shares
 *  may be made anew in a process; only what it lacks is loaded. The site's
 *  Mermaid grammar goes in first, before Shiki's own could be loaded. */
async function ready(): Promise<void> {
  await getHighlighter('js', {
    langs: [MERMAID_GRAMMAR, ...CODE_LANGUAGES],
    themes: [GALLEY_CODE, LAMPBLACK_CODE],
  });
}

/**
 * Code coloured as the site's code blocks are, for a block a component
 * makes from a file rather than from a fence. A file's notation is read
 * out first (`lib/code-notation.ts`): what is shown and copied is the file
 * as the reader writes it, with its marked lines tinted, its notes
 * numbered on their lines and listed under it, its imports folded when it
 * marks lines of its own, and the library's names linked to their entries.
 */
export async function highlightCode(
  source: string,
  lang: string,
  title?: string,
  options: FileOptions = {}
): Promise<ReactNode> {
  await ready();
  const text = source.replace(/\n$/, '');
  const read = options.read ?? readFile(text, lang, title);
  const fold = options.noFold ? undefined : importFold(read);
  const names = namesOf(linkSpots(read.code, name => linkFor(name)));
  return highlight(read.code, {
    ...HIGHLIGHT_OPTIONS,
    lang: LANGUAGE_ALIASES[lang] ?? lang,
    // The notation is read out already, so Shiki's own notation passes
    // have nothing to do here.
    transformers: [MARK_LANGUAGE, fileTransformer(read, fold)],
    components: {
      pre: ({ ref: _ref, ...props }) => (
        <CodeBlock
          {...props}
          title={title}
          language={lang}
          copy={read.code}
          notes={read.notes}
          names={names}
          tag={options.tag}
          standIn={options.standIn}
        />
      ),
      // The one button in coloured code is a note's marker.
      button: props => {
        const own = props as Record<string, unknown>;
        return (
          <NoteMarker
            n={Number(own['data-note'])}
            text={String(own['data-note-text'])}
          />
        );
      },
    },
  });
}
