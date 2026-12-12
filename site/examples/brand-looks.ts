import { createTheme, type Theme } from '@drawsmith/core/theme';

/** Three brands' looks for one diagram. Each gives what differs from the
 *  default theme, at any depth, for light and dark alike. Sizes change
 *  layout as well as the look, so each is made once, outside React. */
export const LOOKS: readonly { name: string; theme: Theme }[] = [
  {
    name: 'Harbour',
    theme: createTheme({
      node: { color: 'sky', strokeWidth: 1.5, radii: { rect: 10, round: 22 } },
      edge: { strokeWidth: 1.5 },
      light: { background: '#f3f7fb', palette: { sky: '#1f6fb5' } },
      dark: { background: '#101a24', palette: { sky: '#7db7ea' } },
    }),
  },
  {
    name: 'Clay',
    theme: createTheme({
      node: { color: 'amber', fontWeight: 600, radii: { rect: 3, round: 8 } },
      edge: { strokeWidth: 2 },
      light: {
        background: '#fbf5ef',
        ink: '#3a2417',
        edge: '#8a5a3c',
        palette: { amber: '#b5522b' },
      },
      dark: {
        background: '#1f1712',
        ink: '#f4e6da',
        edge: '#c99a7a',
        palette: { amber: '#eb9a6e' },
      },
    }),
  },
  {
    name: 'Graphite',
    theme: createTheme({
      node: { color: 'slate', strokeWidth: 2, radii: { rect: 0, round: 0 } },
      edge: { strokeWidth: 2 },
      light: { background: '#ffffff', ink: '#111111', edge: '#111111' },
      dark: { background: '#0b0b0b', ink: '#f2f2f2', edge: '#f2f2f2' },
    }),
  },
];
