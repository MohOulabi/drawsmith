'use client';

import {
  AnchorProvider,
  type TableOfContents,
  TOCItem,
  useActiveAnchor,
} from 'fumadocs-core/toc';
import type { ReactNode } from 'react';

/** Keeps which heading is in view, for the "on this page" rail. */
export function PageAnchors({
  toc,
  children,
}: {
  toc: TableOfContents;
  children: ReactNode;
}) {
  return (
    <AnchorProvider toc={toc} single>
      {children}
    </AnchorProvider>
  );
}

/** The "on this page" rail: the page's headings, the one in view marked,
 *  and the links to the page's source. */
export function OnThisPage({
  toc,
  edit,
}: {
  toc: TableOfContents;
  edit: string;
}) {
  const active = useActiveAnchor();
  return (
    <aside className='toc' aria-label='On this page'>
      {toc.length > 0 ? (
        <>
          <h2>On this page</h2>
          <ul>
            {toc.map(item => (
              <li key={item.url}>
                <TOCItem
                  href={item.url}
                  data-depth={item.depth}
                  data-active={active === item.url.slice(1)}
                >
                  {item.title}
                </TOCItem>
              </li>
            ))}
          </ul>
        </>
      ) : null}
      <div className='edit'>
        <a href={edit}>Edit this page</a>
      </div>
    </aside>
  );
}
