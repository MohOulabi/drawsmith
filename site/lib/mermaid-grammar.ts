import type { LanguageRegistration } from 'shiki';

/*
 * A Mermaid grammar of the site's own. The one Shiki bundles is written
 * for Markdown files and loses its place on a line with two edges in a row
 * (`a --> b[B] --> c`), colouring the rest of the line as one string. This
 * one reads a line token by token, as the engine's parser does: headers
 * and keywords, arrows of every kind, the words inside a node's brackets,
 * edge labels between bars, text after a colon (messages, transitions,
 * members), strings, numbers, comments, and the ids between them.
 */

/** Node brackets, longest first, opening and closing. */
const OPEN = String.raw`\(\[|\[\[|\[\(|\(\(\(|\(\(|\{\{|\[\/|\[\\|>|\[|\(|\{`;
const CLOSE = String.raw`\]\)|\]\]|\)\]|\)\)\)|\)\)|\}\}|\/\]|\\\]|\]|\)|\}`;

/** The header words of every diagram type Mermaid has. */
const HEADERS = [
  'flowchart',
  'graph',
  'sequenceDiagram',
  'classDiagram-v2',
  'classDiagram',
  'stateDiagram-v2',
  'stateDiagram',
  'erDiagram',
  'mindmap',
  'architecture-beta',
  'gantt',
  'pie',
  'journey',
  'gitGraph',
  'timeline',
  'quadrantChart',
  'requirementDiagram',
  'C4Context',
  'block-beta',
].join('|');

/** Words with a meaning of their own inside a diagram. */
const KEYWORDS = [
  'subgraph',
  'end',
  'direction',
  'participant',
  'actor',
  'activate',
  'deactivate',
  'loop',
  'alt',
  'else',
  'opt',
  'par',
  'and',
  'critical',
  'break',
  'rect',
  'note',
  'Note',
  'over',
  'left of',
  'right of',
  'classDef',
  'class',
  'style',
  'linkStyle',
  'click',
  'state',
  'as',
  'autonumber',
  'title',
  'section',
  'box',
  'create',
  'destroy',
  'group',
  'service',
  'junction',
  'in',
].join('|');

/** The grammar, registered under the name `mermaid`. */
export const MERMAID_GRAMMAR: LanguageRegistration = {
  name: 'mermaid',
  scopeName: 'source.mermaid',
  displayName: 'Mermaid',
  patterns: [
    { include: '#comment' },
    { include: '#header' },
    { include: '#cardinality' },
    { include: '#arrow' },
    { include: '#edge-label' },
    { include: '#shape' },
    { include: '#string' },
    { include: '#text-after-colon' },
    { include: '#keyword' },
    { include: '#number' },
    { include: '#id' },
  ],
  repository: {
    comment: {
      match: '%%.*$',
      name: 'comment.line.percentage.mermaid',
    },
    header: {
      match: String.raw`^\s*(${HEADERS})\b(?:\s+(TB|TD|BT|LR|RL))?`,
      captures: {
        1: { name: 'keyword.control.mermaid' },
        2: { name: 'constant.language.direction.mermaid' },
      },
    },
    keyword: {
      match: String.raw`\b(?:${KEYWORDS})\b`,
      name: 'keyword.other.mermaid',
    },
    // ER relationships: ||--o{, }|..|{ and the rest.
    cardinality: {
      match: String.raw`[|}][o|](?:--|\.\.)[o|][|{]`,
      name: 'keyword.operator.cardinality.mermaid',
    },
    arrow: {
      match: String.raw`<<?-{1,2}>>?|<\|--|--\|>|<\|\.\.|\.\.\|>|\*--|--\*|o--|--o|\.\.>|<\.\.|-->>|->>|--x|-x|--\)|-\)|<?(?:-{2,}|={2,}|-\.+-)(?:>|x|o)?|<?-\.->|->`,
      name: 'keyword.operator.arrow.mermaid',
    },
    'edge-label': {
      match: String.raw`(\|)([^|\n]*)(\|)`,
      captures: {
        1: { name: 'punctuation.definition.label.mermaid' },
        2: { name: 'string.unquoted.label.mermaid' },
        3: { name: 'punctuation.definition.label.mermaid' },
      },
    },
    shape: {
      match: String.raw`(${OPEN})([^\]\)\}\n]*?)(${CLOSE})`,
      captures: {
        1: { name: 'punctuation.definition.shape.begin.mermaid' },
        2: { name: 'string.unquoted.label.mermaid' },
        3: { name: 'punctuation.definition.shape.end.mermaid' },
      },
    },
    string: {
      match: '"[^"\\n]*"',
      name: 'string.quoted.double.mermaid',
    },
    'text-after-colon': {
      match: '(:)(.*)$',
      captures: {
        1: { name: 'punctuation.separator.mermaid' },
        2: { name: 'string.unquoted.text.mermaid' },
      },
    },
    number: {
      match: String.raw`\b\d+(?:\.\d+)?\b`,
      name: 'constant.numeric.mermaid',
    },
    id: {
      match: String.raw`[A-Za-z_]\w*(?:-\w+)*`,
      name: 'variable.other.id.mermaid',
    },
  },
};
