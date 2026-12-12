import { coerceDoc, type DiagramDoc } from '@drawsmith/core';
import { Suspense, use } from 'react';
import { WorkflowEditor } from './workflow-editor';

// [!mark read:6] [!note A server that cannot answer stops the app, so a failed read is never saved over.]
async function readWorkflow(): Promise<DiagramDoc> {
  const response = await fetch('/api/workflow');
  if (!response.ok) throw new Error('The workflow could not be read.');
  return coerceDoc(await response.json()).doc;
}

const saved = readWorkflow(); // [!note Asked once, when the app loads, never while rendering.]

export default function App() {
  return (
    <main className='p-6'>
      {/* [!note Shown for the moment the read takes.] */}
      <Suspense fallback={<p>Opening the workflow…</p>}>
        <SavedWorkflow />
      </Suspense>
    </main>
  );
}

function SavedWorkflow() {
  // [!mark load] [!note Waits for the saved workflow, then opens the editor with it.]
  const doc = use(saved);
  return <WorkflowEditor initialDoc={doc} />;
}
