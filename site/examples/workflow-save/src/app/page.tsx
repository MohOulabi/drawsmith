import { connection } from 'next/server';
import { Suspense } from 'react';
import { readWorkflow } from '../../server/workflow-store';
import { WorkflowEditor } from '../workflow-editor';

export default function WorkflowPage() {
  return (
    <main className='p-6'>
      {/* [!note Shown for the moment the read takes.] */}
      <Suspense fallback={<p>Opening the workflow…</p>}>
        <SavedWorkflow />
      </Suspense>
    </main>
  );
}

async function SavedWorkflow() {
  // [!mark load:3] [!note Reads the workflow on every visit, not once when the app is built.]
  await connection();
  const doc = await readWorkflow();
  return <WorkflowEditor initialDoc={doc} />;
}
