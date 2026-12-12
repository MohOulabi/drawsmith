import type { DiagramDoc, IconSet, ShapeDefinition } from '@drawsmith/core';
import type { FontSet } from '@drawsmith/core/font-set';
import type { SceneTransform } from '@drawsmith/core/svg';
import type { Theme } from '@drawsmith/core/theme';

/** One design language for every diagram on the page. Each field is
 *  something `Diagram` takes, or a change to the document before it is
 *  drawn, so a look is plain data and functions you can copy. */
export interface Look {
  /** Lower case, for `data-look` on the page and in the stylesheet. */
  id: string;
  name: string;
  /** A sentence on what the look is after. */
  about: string;
  /** `page` follows the page's light and dark. `own` brings its own
   *  ground, the same in both. */
  ground: 'page' | 'own';
  /** Sizes, weights, corners, dashes, colours, shadows and fonts. */
  theme: Theme;
  /** Fonts beyond the bundled one, so labels are measured in the face
   *  they are drawn in. */
  fontSet?: FontSet;
  /** Shapes of the look's own, named `custom:` in the document. */
  shapes?: readonly ShapeDefinition[];
  icons?: IconSet;
  /** Marks drawn on top of what the engine built. */
  transformScene?: SceneTransform;
  /** The document as this look draws it: its shapes, line ends, routing
   *  and words. It runs once for each document, outside any component. */
  dress?: (doc: DiagramDoc) => DiagramDoc;
}
