'use client';

import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';

/** The page's `<html>` and `<body>`: in Arabic, right to left, under
 *  `/ar`, and in English otherwise. Read from the address while the site
 *  is built, so the static page says its own language. */
export function Document({ children }: { children: ReactNode }) {
  const path = usePathname() ?? '/';
  const ar = path === '/ar' || path.startsWith('/ar/');
  return (
    <html
      lang={ar ? 'ar' : 'en'}
      dir={ar ? 'rtl' : 'ltr'}
      suppressHydrationWarning
    >
      <body>{children}</body>
    </html>
  );
}
