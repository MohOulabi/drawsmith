import { connection } from 'next/server';
import { Suspense } from 'react';
import { FlowEditor } from '../../flow-editor';
import { currentRole } from '../../session';

export default function ReviewPage() {
  return (
    <main
      style={{ width: '100%', maxWidth: 768, margin: '0 auto', padding: 32 }}
    >
      <h1>The order flow</h1>
      <Suspense fallback={<p>Opening the diagram…</p>}>
        <EditorForRole />
      </Suspense>
    </main>
  );
}

// [!mark role:5] [!note Reads the role on your server on every visit, before the editor starts.]
async function EditorForRole() {
  await connection();
  const role = await currentRole();
  return <FlowEditor role={role} />;
}
