import { fromMermaid } from '@drawsmith/core/mermaid';
import { SignUpEditor } from './sign-up-editor';

// [!mark text:11] [!note The same text as on the page that shows the diagram.]
const signUp = `journey
  title Signing up
  section Find us
    Home page: 4: Visitor
    Compare plans: 2: Visitor
  section Sign up
    Fill the form: 3: Visitor
    Confirm email: 1: Visitor, Mailer
  section First use
    First diagram: 5: New user
    Invite a friend: 4: New user`;

export default function EditPage() {
  // [!mark read:2] [!note Read on your server. The document is plain JSON, so it travels to the editor as a prop.]
  const read = fromMermaid(signUp);
  if (read.status !== 'ok') return <p>This text holds no user journey.</p>;
  return (
    <div className='mx-auto w-full max-w-3xl p-8'>
      <SignUpEditor initialDoc={read.doc} />
    </div>
  );
}
