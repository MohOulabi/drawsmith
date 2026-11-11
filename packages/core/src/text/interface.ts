// Text measurement, as core sees it: an interface and one wrapper.
//
// core never measures text itself and never loads a font table (its budget
// is 25 kB gzipped; a face's table is about 13 kB). Whoever renders injects a
// TextMeasurer: the deterministic table measurer from @drawsmith/core/text
// with the faces it loaded, or a host's own (a canvas measurer for a host
// font, which is not deterministic). Line breaks always come from `wrap`, so
// they never depend on who measured.
//
// The types live in the text module, which imports nothing from the rest of
// core, so its own measurer implements them without depending on core; the
// main entry re-exports them, through this file, as its public interface.
export { roundPx } from './rules';
export type {
  FontMetrics,
  TextMeasurer,
  TextStyle,
  WrapResult,
} from './types';
export { wrap } from './wrap';
