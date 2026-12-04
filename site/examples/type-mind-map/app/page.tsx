import { Diagram } from '@drawsmith/react';

// [!mark text:11]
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

export default function Home() {
  return (
    <div className='mx-auto w-full max-w-3xl p-8'>
      {/* [!mark diagram] */}
      <Diagram source={launchPlan} title='Launch plan' colors='system' />
    </div>
  );
}
