import type { ThemeRegistrationRaw } from 'shiki';

/*
 * Code is coloured in the brand's pigments, one theme for each mode. The
 * pigments are the registry's, taken towards the ink only as far as each
 * needs to read at 4.5 to 1 on the code's ground (the sunk ground, and the
 * slightly darker ground of a highlighted line): in Galley ochre, terre
 * verte, verdigris and woad are darkened, and in Lampblack every pigment
 * reads as it is. The site's check measures every token on every page in
 * both modes and fails one under the bar.
 */

/** The colours one mode's code is drawn in, by what they mark. */
interface CodeInks {
  ground: string;
  text: string;
  quiet: string;
  keyword: string;
  string: string;
  number: string;
  name: string;
  type: string;
  property: string;
  tag: string;
}

/** Galley: the sunk ground is #f0edec. */
const GALLEY: CodeInks = {
  ground: '#f0edec',
  text: '#191514',
  quiet: '#575150',
  keyword: '#a03e46',
  string: '#426a4f',
  number: '#7c5c2b',
  name: '#3b6587',
  type: '#7a5283',
  property: '#326b6b',
  tag: '#3b6587',
};

/** Lampblack: the sunk ground is #0c0909. */
const LAMPBLACK: CodeInks = {
  ground: '#0c0909',
  text: '#ece8e8',
  quiet: '#b5b0af',
  keyword: '#da8184',
  string: '#88b898',
  number: '#d6ac72',
  name: '#86b0d5',
  type: '#bb95c4',
  property: '#79b8b7',
  tag: '#86b0d5',
};

/** One TextMate rule. */
interface Rule {
  scope: string[];
  settings: { foreground?: string; fontStyle?: string };
}

function rules(c: CodeInks): Rule[] {
  return [
    {
      scope: ['comment', 'punctuation.definition.comment'],
      settings: { foreground: c.quiet, fontStyle: 'italic' },
    },
    {
      scope: [
        'keyword',
        'storage',
        'storage.type',
        'storage.modifier',
        'keyword.control',
        'keyword.operator.new',
        'keyword.operator.expression',
        'keyword.operator.logical.python',
        'variable.language',
        'keyword.other.important',
        'keyword.operator.arrow.mermaid',
        'keyword.operator.cardinality.mermaid',
      ],
      settings: { foreground: c.keyword },
    },
    {
      scope: [
        'keyword.operator',
        'punctuation',
        'meta.brace',
        'punctuation.definition.tag',
        'punctuation.separator',
        'punctuation.terminator',
        'meta.jsx.children',
      ],
      settings: { foreground: c.quiet },
    },
    {
      scope: [
        'string',
        'string.quoted',
        'string.template',
        'punctuation.definition.string',
        'string.unquoted',
        'markup.inline.raw.string',
      ],
      settings: { foreground: c.string },
    },
    {
      scope: [
        'constant.numeric',
        'constant.language',
        'constant.character',
        'constant.other',
        'support.constant',
        'support.constant.property-value',
        'keyword.other.unit',
        'variable.other.constant',
      ],
      settings: { foreground: c.number },
    },
    {
      scope: [
        'entity.name.function',
        'support.function',
        'meta.function-call entity.name.function',
        'entity.name.command',
        'support.function.builtin',
      ],
      settings: { foreground: c.name },
    },
    {
      scope: [
        'entity.name.type',
        'entity.name.class',
        'support.class',
        'support.type',
        'entity.other.inherited-class',
        'support.class.component',
        'entity.name.type.module',
        'entity.name.namespace',
      ],
      settings: { foreground: c.type },
    },
    {
      scope: [
        'entity.other.attribute-name',
        'variable.other.property',
        'variable.other.object.property',
        'meta.object-literal.key',
        'support.type.property-name',
        'support.type.property-name.json',
        'meta.property-name',
        'entity.name.tag.yaml',
        'variable.parameter',
        'variable.other.option',
      ],
      settings: { foreground: c.property },
    },
    {
      scope: ['entity.name.tag', 'meta.tag.sgml', 'entity.name.tag.css'],
      settings: { foreground: c.tag },
    },
    {
      scope: ['markup.heading', 'markup.heading entity.name'],
      settings: { foreground: c.keyword, fontStyle: 'bold' },
    },
    { scope: ['markup.bold'], settings: { fontStyle: 'bold' } },
    { scope: ['markup.italic'], settings: { fontStyle: 'italic' } },
    {
      scope: ['markup.inline.raw', 'markup.fenced_code', 'markup.raw'],
      settings: { foreground: c.property },
    },
    {
      scope: ['markup.underline.link', 'string.other.link'],
      settings: { foreground: c.name },
    },
    {
      scope: ['markup.list', 'punctuation.definition.list'],
      settings: { foreground: c.quiet },
    },
    {
      scope: ['markup.quote'],
      settings: { foreground: c.quiet, fontStyle: 'italic' },
    },
  ];
}

function theme(
  name: string,
  type: 'light' | 'dark',
  c: CodeInks
): ThemeRegistrationRaw {
  return {
    name,
    type,
    colors: {
      'editor.background': c.ground,
      'editor.foreground': c.text,
    },
    settings: [
      { settings: { foreground: c.text, background: c.ground } },
      ...rules(c),
    ],
  };
}

/** The code theme for Galley, the light mode. */
export const GALLEY_CODE: ThemeRegistrationRaw = theme(
  'galley',
  'light',
  GALLEY
);

/** The code theme for Lampblack, the dark mode. */
export const LAMPBLACK_CODE: ThemeRegistrationRaw = theme(
  'lampblack',
  'dark',
  LAMPBLACK
);

/** Both, as Shiki's dual themes take them. */
export const CODE_THEMES: {
  light: ThemeRegistrationRaw;
  dark: ThemeRegistrationRaw;
} = { light: GALLEY_CODE, dark: LAMPBLACK_CODE };

/*
 * Shiki stops reading a line that takes longer than its time limit (half a
 * second by default) and leaves the rest of it plain. The first line a
 * grammar reads in a build process is slow, since its patterns are compiled
 * then, and slower on a busy machine, so with a limit the same code came
 * out coloured in one build and plain in the next. Every highlighter of the
 * site reads with none.
 */
export const CODE_TIME_LIMIT = 0;
