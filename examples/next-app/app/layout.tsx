import '@drawsmith/core/theme.css';
import '@drawsmith/core/fonts.css';
import './styles.css';

import type { Metadata } from 'next';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { ThemeSwitch } from './theme-switch';

export const metadata: Metadata = {
  title: 'Drawsmith with Next.js',
  description:
    'Diagrams drawn on the server, in the browser, and with no script.',
};

export default function Layout({ children }: { children: ReactNode }) {
  return (
    <html lang='en' suppressHydrationWarning>
      <body>
        <header className='bar'>
          <nav aria-label='Pages'>
            <strong>Drawsmith</strong>
            <Link href='/'>On the server</Link>
            <Link href='/client'>In the browser</Link>
            <Link href='/edit'>Edited</Link>
            <Link href='/static'>No script</Link>
          </nav>
          <ThemeSwitch />
        </header>
        <main>{children}</main>
      </body>
    </html>
  );
}
