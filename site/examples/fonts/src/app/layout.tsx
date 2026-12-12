import '@drawsmith/core/theme.css';
import '@drawsmith/core/fonts.css';
import { fontFaceCss } from '@drawsmith/core/font-set'; // [!code ++]
import type { ReactNode } from 'react';
import { brandFonts } from '../brand-fonts'; // [!code ++]

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang='en'>
      <head>
        {/* [!mark faces] [!code ++] [!note Written on your server into every page, so the font is there before any script runs.] */}
        <style>{fontFaceCss(brandFonts)}</style>
      </head>
      <body>{children}</body>
    </html>
  );
}
