/** The words of the bar and the beta note, for a page in another
 *  language. English unless given. */
export interface FrameWords {
  skip: string;
  search: string;
  docs: string;
  editor: string;
  examples: string;
  source: string;
  sourceName: string;
  toDark: string;
  toLight: string;
  betaLabel: string;
  betaLead: string;
  betaRest: string;
  stable: string;
}

/** The bar's and the beta note's words in English. */
export const FRAME_WORDS: FrameWords = {
  skip: 'Skip to the page',
  search: 'Search the docs',
  docs: 'Docs',
  editor: 'Editor',
  examples: 'Examples',
  source: 'GitHub',
  sourceName: 'Drawsmith on GitHub',
  toDark: 'Use dark mode',
  toLight: 'Use light mode',
  betaLabel: 'Before version 1',
  betaLead: 'Beta before version 1.',
  betaRest: 'The document format and the API may still change.',
  stable: 'What stays stable',
};
