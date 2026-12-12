import { createTheme } from '@drawsmith/core/theme';

// [!mark theme:4] [!note Only what differs from the default. The rest is filled in for you.]
export const brandTheme = createTheme({
  node: { strokeWidth: 1.5, fontWeight: 600, radii: { rect: 8, round: 20 } },
  edge: { strokeWidth: 1.5 },
});

// [!mark notice:4] [!note Square corners, heavy lines and rose boxes, for the one diagram that warns.]
export const noticeTheme = createTheme({
  node: { color: 'rose', strokeWidth: 2.5, radii: { rect: 0, round: 0 } },
  edge: { strokeWidth: 2.5 },
});
