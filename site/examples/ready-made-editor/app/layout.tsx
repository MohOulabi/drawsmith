// [!mark styles:2]
import '@drawsmith/core/theme.css';
import '@drawsmith/core/fonts.css'; // [!note Each box is sized for this font, so without it the words sit wrong.]
import type { ReactNode } from 'react';
import './globals.css';

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang='en'>
      <body>{children}</body>
    </html>
  );
}
