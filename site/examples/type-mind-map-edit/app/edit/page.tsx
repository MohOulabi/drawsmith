import { fromMermaid } from '@drawsmith/core/mermaid';
import { LaunchPlanEditor } from './launch-plan-editor';

// [!mark text:11] [!note The same text as on the page that shows the diagram.]
const launchPlan = `mindmap
  root((Launch))
    Product
      Docs
      Pricing page
    Marketing
      Launch post
      Newsletter
    Support
      Help centre
      [Status page]`;

export default function EditPage() {
  // [!mark read:2] [!note Read on your server. The document is plain JSON, so it travels to the editor as a prop.]
  const read = fromMermaid(launchPlan);
  if (read.status !== 'ok') return <p>This text holds no mind map.</p>;
  return (
    <div className='mx-auto w-full max-w-3xl p-8'>
      <LaunchPlanEditor initialDoc={read.doc} />
    </div>
  );
}
