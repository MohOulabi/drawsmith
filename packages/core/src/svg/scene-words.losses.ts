/**
 * What each output does not keep of the words a scene item carries (its
 * link, its opacity and its shadow), for the document `sceneWords` in `test-docs.ts`,
 * and what each makes of a host's shape, for `hostShapes` beside it.
 * It is the one list: the tests that hold each output to that document
 * read their expectations from here, so an output that starts to keep
 * less fails, and one that keeps more has its row changed in the same
 * commit. An output not listed here does not exist yet. Test use only.
 */

/** A word of the scene beyond an item's elements. */
export type SceneWord = 'href' | 'opacity' | 'shadow';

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
 * entry, the command line's and the export dialog's; `markdown` is the
 * inline SVG the Markdown plugins write.
 */
export const SCENE_WORD_LOSSES: Record<
  'svg' | 'viewer' | 'canvas' | 'far' | 'flat' | 'png' | 'markdown',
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

/** What a Mermaid writer makes of the document. */
export interface MermaidLosses {
  /** Whether the node's link is written, as a `click` line or the type's
   *  own form. Where it is not, a warning says so, or says the node
   *  itself was left out. */
  link: boolean;
  /** How many warnings of each code the writer gives. Opacity and a
   *  shadow are never written: each is among the `dropped` ones, by its
   *  own name where the type writes style properties and with the whole
   *  style where it writes none. */
  warnings: Readonly<Record<string, number>>;
}

/** Every Mermaid type `toMermaid` writes, asked for by name. */
export const MERMAID_LOSSES: Record<string, MermaidLosses> = {
  flowchart: { link: true, warnings: { dropped: 5 } },
  sequence: { link: false, warnings: { 'written-as': 1, skipped: 16 } },
  class: {
    link: true,
    warnings: {
      'written-as': 1,
      dropped: 10,
      'not-reimported': 1,
      approximate: 2,
    },
  },
  er: {
    link: false,
    warnings: {
      'written-as': 1,
      dropped: 9,
      'not-reimported': 2,
      approximate: 2,
    },
  },
  state: {
    link: false,
    warnings: {
      'written-as': 1,
      dropped: 9,
      'not-reimported': 1,
      approximate: 1,
    },
  },
  requirement: {
    link: false,
    warnings: {
      'written-as': 1,
      dropped: 9,
      'not-reimported': 14,
      approximate: 16,
    },
  },
  c4: {
    link: true,
    warnings: {
      'written-as': 1,
      dropped: 6,
      'not-reimported': 2,
      approximate: 3,
    },
  },
  mindmap: {
    link: false,
    warnings: {
      'written-as': 1,
      dropped: 8,
      'not-reimported': 3,
      approximate: 1,
    },
  },
  timeline: {
    link: false,
    warnings: {
      'written-as': 1,
      dropped: 8,
      'not-reimported': 2,
      approximate: 1,
    },
  },
  journey: {
    link: false,
    warnings: {
      'written-as': 1,
      dropped: 8,
      'not-reimported': 1,
      approximate: 2,
    },
  },
  kanban: {
    link: false,
    warnings: {
      'written-as': 1,
      dropped: 8,
      'not-reimported': 1,
      approximate: 1,
    },
  },
  architecture: {
    link: false,
    warnings: { 'written-as': 1, dropped: 5, 'not-reimported': 2 },
  },
};
