import '@drawsmith/core/theme.css';
import '@drawsmith/core/fonts.css';
import type { ReactNode } from 'react';
import './globals.css';
import './brand.css'; // [!mark brand] [!code ++] [!note After theme.css, so your colours win over the defaults.]

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang='en'>
      <body>{children}</body>
    </html>
  );
}
