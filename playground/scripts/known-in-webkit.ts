// The viewer's and the editing page's checks that fail in WebKit for a
// reason found and stated, by name.

/**
 * Checks that fail in WebKit for a reason found and stated, by name. A check
 * listed here that passes in WebKit prints a note, so the list stays true.
 */
export const VIEWER_KNOWN_IN_WEBKIT: Record<string, string> = {
  'Arabic and English: every line is drawn no wider than measured, inside its node':
    'WebKit shapes a line that mixes Arabic and Latin as separate runs and gives a colour emoji a whole-pixel advance, so such lines are up to 2 px wider at 100% than the font tables measure (Chrome matches them); every line stays inside its box',
  "the field's first line starts within a pixel of the drawn label's":
    'At the default label size of 14.5 px a textarea’s line box starts on a whole pixel in both engines, and WebKit sets SVG text half a pixel lower than Chrome does, so the field’s first line starts 1.1 px above the drawn label in WebKit and 0.6 px in Chrome; the same is measured with Inter at 14.5 px, and at 15 px both engines are within 0.1 px',
  'Enter commits: the field closes, the label is drawn where it was typed, and the node stays selected with the canvas focused':
    'At the default label size of 14.5 px a textarea’s line box starts on a whole pixel in both engines, and WebKit sets SVG text half a pixel lower than Chrome does, so the field’s first line starts 1.1 px above the drawn label in WebKit and 0.6 px in Chrome; the same is measured with Inter at 14.5 px, and at 15 px both engines are within 0.1 px',
  'on every built-in shape, empty, one line and three, at its own size and resized, the field stands within a unit of the drawn text':
    'The same 14.5 px line box as above: the field’s first line starts 1.13 units above the drawn label in WebKit on every shape and 0.63 in Chrome, so the field is placed the same in both engines and only the engines’ text differs',
  'and its line, bold mid-word, is as wide as the drawn one':
    'An Arabic word whose letters change face mid-word is joined across the change with a ZWJ, which the bundled Fustat has no glyph for; Chrome shapes the joiner with the letters round it (81.5 px drawn, 81.4 measured), and WebKit draws it from a fallback font that breaks the run, so its own SVG text is 97.3 px and its field, held to the measured width, wraps the word; the label as text is the same in both',
  'cards ride along as a growing diagram glides to its new layout':
    'read between frames, the card of the node holding a button trails its drawing by up to 2 px in mid-glide; read at every animation frame it is on its node, so whether Safari ever paints the gap is not shown headless',
};
