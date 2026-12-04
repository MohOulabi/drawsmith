import type { ReactNode } from 'react';
import { DocsFrame } from '~/components/docs-frame';
import { PreviewColours } from '~/components/preview-colours';
import { docsNav } from '~/lib/nav';
import './docs-pages.css';

export default function Layout({ children }: { children: ReactNode }) {
  return (
    <>
      <PreviewColours />
      <DocsFrame areas={docsNav()}>{children}</DocsFrame>
    </>
  );
}
