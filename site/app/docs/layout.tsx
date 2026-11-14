import type { ReactNode } from 'react';
import { DocsFrame } from '~/components/docs-frame';
import { docsNav } from '~/lib/nav';
import './docs-pages.css';

export default function Layout({ children }: { children: ReactNode }) {
  return <DocsFrame areas={docsNav()}>{children}</DocsFrame>;
}
