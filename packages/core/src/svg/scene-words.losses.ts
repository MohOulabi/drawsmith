/**
 * What each output does not keep of the words a scene item carries (its
 * link, its opacity, its shadow and its turn), for the document `sceneWords` in `test-docs.ts`,
 * what each makes of a host's shape, for `hostShapes` beside it, and of
 * turned nodes, for `rotated`.
 * It is the one list: the tests that hold each output to that document
 * read their expectations from here, so an output that starts to keep
 * less fails, and one that keeps more has its row changed in the same
 * commit. An output not listed here does not exist yet. Test use only.
 */

/** A word of the scene beyond an item's elements. */
export type SceneWord = 'href' | 'opacity' | 'shadow' | 'rotation';

/** What one output leaves out, and why. */
export interface OutputLosses {
  /** The words it does not keep. */
  loses: readonly SceneWord[];
  /** Why, in a sentence for each word; absent when it keeps them all. */
  why?: string;
}

/**
 * The outputs that draw a scene. `svg` is `renderSvg`, which the command
 * line's `render` and the export dialog's SVG also are; `viewer` is
 * `SceneSvg`, `<Diagram>` and the server entry; `canvas` is an editing
 * session drawn by `<Canvas>`, small or large; `far` is the merged
 * drawing of a view far away; `flat` is `flattenSvg`; `png` is every PNG
 * entry, the command line's and the export dialog's; `pdf` is the PDF
 * entry, the command line's and the export dialog's; `markdown` is the
 * inline SVG the Markdown plugins write.
 */
export const SCENE_WORD_LOSSES: Record<
  'svg' | 'viewer' | 'canvas' | 'far' | 'flat' | 'png' | 'pdf' | 'markdown',
  OutputLosses
> = {
  svg: { loses: [] },
  viewer: { loses: [] },
  canvas: {
    loses: ['href'],
    why: 'An editor never follows a link: a press on a node selects it.',
  },
  far: {
    loses: ['href', 'shadow'],
    why: 'Nothing in the merged drawing is an element a reader reaches; a linked node the keyboard is on stays a real item over it. Seen from far away a shadow is a smudge a few pixels across, so shadows are switched off from the first far level.',
  },
  flat: { loses: [] },
  png: {
    loses: ['href'],
    why: 'A picture made of pixels cannot hold a link. Nothing is reported.',
  },
  pdf: { loses: [] },
  markdown: { loses: [] },
};

/**
 * What the outputs make of a host's shape, for the document `hostShapes`
 * in `test-docs.ts`, which holds a shape whose parts each have an opacity
 * of their own and a shape nothing defines. Every output listed in
 * `SCENE_WORD_LOSSES` draws the first with its definition, parts and
 * their opacity included, when it is given the definition: none loses
 * any of it, and the tests of each read these values. Mermaid cannot draw
 * a host's shape at all, and says so.
 */
export const HOST_SHAPE_WORDS: {
  /** Every opacity an output that draws the scene writes, in the order
   *  written: the first card's band and rule, the faded card's own and
   *  then its band and rule. */
  opacities: readonly string[];
  /** The shape names sizing gives a `shape-not-drawn` note for: `given`
   *  with the card's definition, `bare` with none. */
  notDrawn: { given: readonly string[]; bare: readonly string[] };
  /** What every Mermaid type writes: one `stand-in` warning for each
   *  shape name, defined or not, the card as the built-in its definition
   *  names (`given`) or as a rectangle without it (`bare`). */
  mermaid: { standIns: number; given: string; bare: string };
} = {
  opacities: ['0.25', '0.5', '0.5', '0.25', '0.5'],
  notDrawn: {
    given: ['custom:not-given'],
    bare: ['custom:fixture-card', 'custom:not-given'],
  },
  mermaid: { standIns: 2, given: 'round', bare: 'rect' },
};

/**
 * What the outputs make of the document `rotated` in `test-docs.ts`. Every
 * output listed in `SCENE_WORD_LOSSES` that keeps `rotation` writes these
 * turns, and every one that keeps `shadow` these offsets of the copies,
 * each in the order written: the tests of each read them.
 */
export const ROTATED_WORDS: {
  /** The angle of each turned node, in degrees: the four turned nodes of
   *  the first row, the diamond, the box with the port, the hourglass, the
   *  report and the card mirrored both ways. The member of the
   *  stack says 40 and is not turned, and a mirror adds no turn. */
  turns: readonly string[];
  /** How far each node's copies are moved among its turned elements, so
   *  that the shadow falls 6 units down the page under every one: upright,
   *  then at 45, 90, 180 and 30 degrees, then the delay mirrored
   *  across, whose copies are mirrored and not moved otherwise, and the
   *  card mirrored both ways and turned 30 degrees. */
  offsets: readonly string[];
} = {
  turns: ['45', '90', '180', '30', '20', '90', '35', '15', '30'],
  offsets: ['0 6', '4.24 4.24', '6 0', '0 -6', '3 5.2', '0 6', '3 5.2'],
};

/**
 * The dash patterns of the dashed outlines of `sceneWords`, in the order
 * an output that draws the scene writes them: the frame that casts, then
 * the plain node, each in the default theme's dash for lines. Every
 * output keeps them: the tests of the SVG, the flat SVG and the PDF read
 * them.
 */
export const OUTLINE_DASHES: readonly string[] = ['4 4', '4 4'];

/**
 * The dash patterns of the `dashes` document, in the order an output that
 * draws the scene writes them: the dotted frame, the dotted line, the
 * dashed line, the thicker dotted line, then the dashed node, the dotted
 * node in the frame and the dotted diamond, the dots in the default
 * theme's dot for lines. The node with dots on a solid outline writes
 * none. Every output keeps them: the tests of the SVG, the flat SVG and
 * the PDF read them, and the PNG is held to its pixels.
 */
export const DASH_STYLE_PATTERNS: readonly string[] = [
  '1.5 3',
  '1.5 3',
  '4 4',
  '1.5 3',
  '4 4',
  '1.5 3',
  '1.5 3',
];

/** What a Mermaid writer makes of the document. */
export interface MermaidLosses {
  /** Whether the node's link is written, as a `click` line or the type's
   *  own form. Where it is not, a warning says so, or says the node
   *  itself was left out. */
  link: boolean;
  /** How many warnings of each code the writer gives. Opacity and a
   *  shadow are never written: each is among the `dropped` ones, by its
   *  own name where the type writes style properties and with the whole
   *  style where it writes none. The turned node's angle is one more
   *  `dropped` wherever the node is written. A dashed outline is written
   *  as `stroke-dasharray` where the type writes style properties, and
   *  is one more `dropped` in C4, which has no word for it; a frame's
   *  padding is one more `dropped` where the type writes styles. */
  warnings: Readonly<Record<string, number>>;
}

/** Every Mermaid type `toMermaid` writes, asked for by name. */
export const MERMAID_LOSSES: Record<string, MermaidLosses> = {
  flowchart: { link: true, warnings: { dropped: 7 } },
  sequence: { link: false, warnings: { 'written-as': 1, skipped: 16 } },
  class: {
    link: true,
    warnings: {
      'written-as': 1,
      dropped: 11,
      'not-reimported': 1,
      approximate: 2,
    },
  },
  er: {
    link: false,
    warnings: {
      'written-as': 1,
      dropped: 10,
      'not-reimported': 2,
      approximate: 2,
    },
  },
  state: {
    link: false,
    warnings: {
      'written-as': 1,
      dropped: 11,
      'not-reimported': 1,
      approximate: 1,
    },
  },
  requirement: {
    link: false,
    warnings: {
      'written-as': 1,
      dropped: 10,
      'not-reimported': 14,
      approximate: 16,
    },
  },
  c4: {
    link: true,
    warnings: {
      'written-as': 1,
      dropped: 9,
      'not-reimported': 2,
      approximate: 3,
    },
  },
  mindmap: {
    link: false,
    warnings: {
      'written-as': 1,
      dropped: 9,
      'not-reimported': 3,
      approximate: 1,
    },
  },
  timeline: {
    link: false,
    warnings: {
      'written-as': 1,
      dropped: 9,
      'not-reimported': 2,
      approximate: 1,
    },
  },
  journey: {
    link: false,
    warnings: {
      'written-as': 1,
      dropped: 9,
      'not-reimported': 2,
      approximate: 2,
    },
  },
  kanban: {
    link: false,
    warnings: {
      'written-as': 1,
      dropped: 10,
      approximate: 1,
    },
  },
  architecture: {
    link: false,
    warnings: { 'written-as': 1, dropped: 6, 'not-reimported': 2 },
  },
};

/** A look a run of text carries, as the outputs keep it or not: its
 *  weight, slant, lines, colour, size, font, link, and the joiners
 *  written where an Arabic letter joins across a change of face. */
export type RunWord =
  | 'weight'
  | 'slant'
  | 'underline'
  | 'strike'
  | 'colour'
  | 'size'
  | 'font'
  | 'link'
  | 'joiner';

/** What one output leaves out of a label's runs, and why. */
export interface RunLosses {
  /** The looks it does not keep. */
  loses: readonly RunWord[];
  /** Why, in a sentence for each look; absent when it keeps them all. */
  why?: string;
}

/**
 * What each output does not keep of labels in several looks, for the
 * document `richText` in `test-docs.ts`, with the outputs as
 * `SCENE_WORD_LOSSES` names them. The tests of each output read it, so an
 * output that keeps less fails and one that keeps more has its row
 * changed in the same commit.
 */
export const RICH_TEXT_LOSSES: Record<
  keyof typeof SCENE_WORD_LOSSES,
  RunLosses
> = {
  svg: { loses: [] },
  viewer: { loses: [] },
  canvas: {
    loses: ['link'],
    why: 'An editor never follows a link, a run of text no more than a node.',
  },
  far: {
    loses: [
      'weight',
      'slant',
      'underline',
      'strike',
      'colour',
      'size',
      'font',
      'link',
      'joiner',
    ],
    why: 'Seen from far away no text is drawn at all, runs or not.',
  },
  flat: { loses: [] },
  png: {
    loses: ['link'],
    why: 'A picture made of pixels cannot hold a link. Nothing is reported.',
  },
  pdf: { loses: [] },
  markdown: { loses: [] },
};

/**
 * What an output that keeps every look of `richText`'s runs writes: how
 * many runs carry each attribute of a `<tspan>`, how many runs link, and
 * how many zero width joiners it holds. An output that loses a look
 * writes none of that look.
 */
export const RICH_TEXT_WORDS: {
  runs: number;
  attributes: Readonly<Record<string, number>>;
  underlines: number;
  strikes: number;
  links: number;
  joiners: number;
} = {
  runs: 17,
  attributes: {
    fill: 4,
    'font-family': 1,
    'font-size': 1,
    'font-weight': 5,
    'font-style': 2,
    'text-decoration': 13,
  },
  underlines: 6,
  strikes: 7,
  links: 1,
  joiners: 4,
};

/**
 * What the Mermaid writers keep of `richText`'s runs: the flowchart writes
 * a run's weight (bold from 600), slant, underline and line through as
 * `<b>`, `<i>`, `<u>` and `<s>` in the label, which reading it back turns
 * into runs again, and says once per element that a colour, size, font
 * or link inside a label was left out; every other type keeps no runs and
 * says so for each element that has them. A look over a whole label is
 * the element's style, which each type keeps as it keeps a style.
 */
export const RICH_TEXT_MERMAID: {
  keeps: Readonly<Record<string, readonly RunWord[]>>;
  /** What the flowchart reads back for the node `api`. */
  api: readonly { text: string; fontWeight?: number; italic?: boolean }[];
} = {
  keeps: { flowchart: ['weight', 'slant', 'underline', 'strike'] },
  api: [
    { text: 'Orders', fontWeight: 700 },
    { text: ' API\nv2 ' },
    { text: 'beta', italic: true },
  ],
};

/**
 * The solid grounds the `labelFills` document's own label fills are drawn
 * in, a palette key standing for its colour in the mode drawn: the amber
 * line's, the dark and the light hex lines', and the violet line's, whose
 * three labels share it. The translucent one is mixed over the frame
 * behind it and is not listed. Every output keeps them: the tests of the
 * SVG, the flat SVG and the PDF read them, and the PNG is held to its
 * pixels.
 */
export const LABEL_FILL_GROUNDS: readonly string[] = [
  'amber',
  '#1e293b',
  '#fde68a',
  'violet',
];

/**
 * What each output makes of the `gradients` document's fills that fade
 * into a second colour: `keeps` the outputs that draw every gradient as
 * the SVG does, and what the others do instead. The tests of the SVG, the
 * flat SVG, the PDF and both React writers read the stop colours; the PNG
 * is held to its pixels.
 */
export const GRADIENT_LOSSES: {
  keeps: readonly ('svg' | 'viewer' | 'canvas' | 'flat' | 'png' | 'pdf')[];
  /** The merged drawing seen from far away paints each gradient as its
   *  first colour, since a merged path has no gradient of its own. */
  far: 'first-stop';
  /** The PDF paints a gradient at its first colour's opacity: a blend
   *  between two colours of different opacity is drawn at the first's. */
  pdfOpacity: 'first-stop';
  /** The stop colours of the document's gradients, by element, as the
   *  scene writes them (a palette key as its variable). */
  stops: Readonly<Record<string, readonly [string, string]>>;
} = {
  keeps: ['svg', 'viewer', 'canvas', 'flat', 'png', 'pdf'],
  far: 'first-stop',
  pdfOpacity: 'first-stop',
  stops: {
    sky: ['var(--drawsmith-sky)', 'var(--drawsmith-violet)'],
    tint: ['var(--drawsmith-emerald-soft)', 'var(--drawsmith-teal)'],
    night: ['#1e293b', '#0f172a'],
    dusk: ['#fde68a', '#1e293b'],
    mirror: ['var(--drawsmith-indigo)', 'var(--drawsmith-sky)'],
    turned: ['var(--drawsmith-rose)', 'var(--drawsmith-amber)'],
    own: ['var(--drawsmith-teal)', 'var(--drawsmith-emerald)'],
    zone: ['var(--drawsmith-amber)', 'var(--drawsmith-rose)'],
  },
};

/**
 * The lines of the `lineJumps` document that jump, each as `renderSvg`
 * writes its line: an arc, a gap and two crossings drawn as one arc. The
 * other lines cross straight. Every output keeps them: the SVG string,
 * both React writers and the flat SVG write these paths as they are, the
 * far drawing keeps them in its merged lines (where a jump is a pixel or
 * two across), the PDF draws each arc as cubic curves and each gap as a
 * new subpath, and the PNG is held to its pixels.
 */
export const LINE_JUMP_PATHS: Readonly<Record<string, string>> = {
  a2: 'M190,40 L190,115 A5,5 0 0 0 190,125 L190,232.8',
  g2: 'M610,40 L610,115 M610,125 L610,232.8',
  m3: 'M1030,40 L1030,95 A12.5,5 0 0 0 1030,120 L1030,232.8',
};
