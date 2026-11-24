import type { DiagramStore } from '@drawsmith/core/edit';
import {
  createEditor,
  createKeymap,
  DEFAULT_BINDINGS,
  detectPlatform,
  type KeyBinding,
  mergeLabels,
} from '@drawsmith/dom/edit';

// Keys of your own, after the defaults: a later binding for the same
// chord wins. Mod is Cmd on a Mac and Ctrl everywhere else.
const BINDINGS: readonly KeyBinding[] = [
  ...DEFAULT_BINDINGS,
  { keys: 'Mod+E', command: 'align', args: { edge: 'center' } },
];

// Your words over the English ones. Every key you leave out stays English.
const LABELS = mergeLabels({ canvas: 'Order flow' });

export function startEditor(svg: SVGSVGElement, store: DiagramStore) {
  return createEditor(svg, {
    store,
    keymap: createKeymap(BINDINGS, { platform: detectPlatform() }),
    labels: LABELS,
    // Told what each copy, cut and paste did, to say so in your own words.
    onClipboard: result => {
      if (result.status !== 'ok')
        console.warn(`The ${result.operation} failed.`);
    },
  });
}
