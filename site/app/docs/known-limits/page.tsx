import type { Metadata } from 'next';
import { Moved, movedMetadata } from '~/components/moved';
import { MOVED_PAGES, type MovedPage } from '~/lib/share';

const PAGE = MOVED_PAGES.find(
  p => p.from === '/docs/known-limits'
) as MovedPage;

export const metadata: Metadata = movedMetadata(PAGE);

export default function Page() {
  return <Moved page={PAGE} />;
}
