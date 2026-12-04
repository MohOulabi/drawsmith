'use client';

import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';

/* With no script, tabs cannot be chosen: every tab of code is shown, one
   after another under its file's name, and the row of tabs is hidden. */
const NO_SCRIPT =
  "<style>.code-tabs-list{display:none}.code-tabs [role='tabpanel'][data-state='inactive']{display:block}.code-tabs [role='tabpanel']+[role='tabpanel']{border-top:1px solid var(--lw-rule)}</style>";

/** The page's `<html>` and `<body>`: in Arabic, right to left, under
 *  `/ar`, and in English otherwise. Read from the address while the site
 *  is built, so the static page says its own language. */
export function Document({
  children,
  className,
}: {
  children: ReactNode;
  /** Classes for `<html>`, such as a font's variable. */
  className?: string;
}) {
  const path = usePathname() ?? '/';
  const ar = path === '/ar' || path.startsWith('/ar/');
  return (
    <html
      lang={ar ? 'ar' : 'en'}
      dir={ar ? 'rtl' : 'ltr'}
      className={className ? `lineweight ${className}` : 'lineweight'}
      suppressHydrationWarning
    >
      <body>
        <noscript
          // biome-ignore lint/security/noDangerouslySetInnerHtml: a fixed rule of this file, for a page read with no script
          dangerouslySetInnerHTML={{ __html: NO_SCRIPT }}
        />
        {children}
      </body>
    </html>
  );
}
