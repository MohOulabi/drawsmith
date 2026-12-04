import { fromMermaid } from '@drawsmith/core/mermaid';
import { ReleasesEditor } from './releases-editor';

// [!mark text:9] [!note The same text as on the page that shows the diagram.]
const releases = `timeline
  title Releases this year
  section Beta
    March : Private beta : First ten teams
    May : Public beta
  section Launch
    July : Version 1.0 : Pricing page
    : Status page
    October : Version 1.1`;

export default function EditPage() {
  // [!mark read:2] [!note Read on your server. The document is plain JSON, so it travels to the editor as a prop.]
  const read = fromMermaid(releases);
  if (read.status !== 'ok') return <p>This text holds no timeline.</p>;
  return (
    <div className='mx-auto w-full max-w-3xl p-8'>
      <ReleasesEditor initialDoc={read.doc} />
    </div>
  );
}
