import { connection } from 'next/server';
import { Suspense } from 'react';
import { currentRole } from '../../lib/session';
import { FlowEditor } from './flow-editor';

export default function ReviewPage() {
  return (
    <main className='mx-auto w-full max-w-3xl p-8'>
      <h1 className='mb-4 text-2xl font-semibold'>The order flow</h1>
      <Suspense fallback={<p>Opening the diagram…</p>}>
        <EditorForRole />
      </Suspense>
    </main>
  );
}

// [!mark role:5]
async function EditorForRole() {
  await connection();
  const role = await currentRole();
  return <FlowEditor role={role} />;
}
