'use client';

import { Direction } from 'radix-ui';
import type * as React from 'react';

/**
 * Tells every primitive inside it which way the page reads, so arrow keys,
 * submenus and sliders follow it. Set it beside `dir` on the page's root:
 * the primitives read this and not the document.
 */
function DirectionProvider({
  dir,
  children,
}: {
  dir: 'ltr' | 'rtl';
  children: React.ReactNode;
}): React.JSX.Element {
  return <Direction.Provider dir={dir}>{children}</Direction.Provider>;
}

export { DirectionProvider };
