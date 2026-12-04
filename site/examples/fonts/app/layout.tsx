import '@drawsmith/core/theme.css';
import '@drawsmith/core/fonts.css';
import { fontFaceCss } from '@drawsmith/core/font-set'; // [!code ++]
import type { ReactNode } from 'react';
import { brandFonts } from '../lib/brand-fonts'; // [!code ++]
import './globals.css';

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang='en'>
      <head>
        {/* [!mark faces] [!code ++] [!note One @font-face rule for each face, so the page draws the font the labels were measured in.] */}
        <style>{fontFaceCss(brandFonts)}</style>
      </head>
      <body>{children}</body>
    </html>
  );
}
