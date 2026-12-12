import { Suspense, use } from 'react';
import { FlowEditor } from './flow-editor';
import { currentRole } from './session';

// [!mark ask] [!note Asked once, when the app loads, and never again on a render.]
const roleRead = currentRole();

export default function App() {
  return (
    <div
      style={{ width: '100%', maxWidth: 768, margin: '0 auto', padding: 32 }}
    >
      <h1>The order flow</h1>
      <Suspense fallback={<p>Opening the diagram…</p>}>
        <EditorForRole />
      </Suspense>
    </div>
  );
}

// [!mark role:3] [!note The editor starts only once the role has arrived, so it never opens editable for a viewer.]
function EditorForRole() {
  return <FlowEditor role={use(roleRead)} />;
}
