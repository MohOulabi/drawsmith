import { DEFAULT_THEME, themeVariables } from '@drawsmith/core/theme';

function block(selector: string, mode: 'light' | 'dark'): string {
  const lines = themeVariables(DEFAULT_THEME, mode)
    .map(([name, value]) => `${name}:${value}`)
    .join(';');
  return `${selector}{${lines}}`;
}

/* A reader's example often says `colors='system'`, which is right in their
   app: the diagram follows their computer. On these pages the reader may
   have chosen light or dark by hand, so a diagram that followed the
   computer could be dark on a light page. Inside a live example a
   diagram's own mode gives way to the page's. */
/* Examples that are about the mode itself: their diagram keeps the mode
   its own control sets. */
const OWN_MODE = ['diagram-colors'];
const KEEP = OWN_MODE.map(name => `:not([data-example='${name}'] *)`).join('');

const CSS = [
  block(
    `html:not(.dark) .example-result [data-drawsmith-mode='dark']${KEEP}`,
    'light'
  ),
  block(
    `html.dark .example-result [data-drawsmith-mode='light']${KEEP}`,
    'dark'
  ),
].join('');

/** The colours of a live example's diagrams, held to the page's own
 *  light or dark. */
export function PreviewColours() {
  // biome-ignore lint/security/noDangerouslySetInnerHtml: a stylesheet built here from the theme's own values
  return <style dangerouslySetInnerHTML={{ __html: CSS }} />;
}
