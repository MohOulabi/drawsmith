// [!mark styles:3]
import '@drawsmith/core/theme.css';
import '@drawsmith/core/fonts.css';
import '../index.css';
import type { ReactNode } from 'react';

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang='en'>
      <body>{children}</body>
    </html>
  );
}
