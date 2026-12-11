import '@drawsmith/core/theme.css';
import '@drawsmith/core/fonts.css';
import { fontFaceCss } from '@drawsmith/core/font-set'; // [!code ++]
import { MONO_FONT_SET } from '@drawsmith/core/font-set/mono'; // [!code ++]
import type { ReactNode } from 'react';
import './globals.css';

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang='en'>
      <head>
        {/* [!mark faces] [!code ++] [!note One @font-face rule for each weight of the set, so the page draws the font the labels were measured in.] */}
        <style>{fontFaceCss(MONO_FONT_SET)}</style>
      </head>
      <body>{children}</body>
    </html>
  );
}
