import { FRAME_WORDS, type FrameWords } from '~/components/frame-words';
import type { Copy } from './copy';

/** The bar's and the beta note's words, in the page's language. */
export function frameWords(t: Copy): FrameWords {
  return {
    ...FRAME_WORDS,
    skip: t.skip,
    search: t.nav.search,
    docs: t.nav.docs,
    editor: t.nav.editor,
    examples: t.nav.examples,
    source: t.nav.source,
    sourceName: t.nav.sourceName,
    toDark: t.nav.toDark,
    toLight: t.nav.toLight,
    betaLabel: t.betaNote.label,
    betaLead: t.betaNote.lead,
    betaRest: t.betaNote.rest,
    stable: t.betaNote.stable,
  };
}
