import { fromMermaid } from '@drawsmith/core/mermaid';
import { PasswordResetEditor } from './password-reset-editor';

// [!mark text:23] [!note The same text as on the page that shows the diagram.]
const passwordReset = `requirementDiagram
  functionalRequirement reset {
    id: AUTH-4
    text: A person can reset a forgotten password by email.
    risk: medium
    verifymethod: test
  }
  performanceRequirement fast {
    id: AUTH-5
    text: The reset email arrives within a minute.
    risk: low
    verifymethod: analysis
  }
  element mailer {
    type: service
    docref: services/mailer
  }
  element "reset test" {
    type: test suite
  }
  mailer - satisfies -> reset
  "reset test" - verifies -> reset
  fast - refines -> reset`;

export default function EditPage() {
  // [!mark read:3] [!note Read on your server. The document is plain JSON, so it travels to the editor as a prop.]
  const read = fromMermaid(passwordReset);
  if (read.status !== 'ok')
    return <p>This text holds no requirement diagram.</p>;
  return (
    <div className='mx-auto w-full max-w-3xl p-8'>
      <PasswordResetEditor initialDoc={read.doc} />
    </div>
  );
}
