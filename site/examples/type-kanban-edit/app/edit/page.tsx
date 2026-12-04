import { fromMermaid } from '@drawsmith/core/mermaid';
import { SprintEditor } from './sprint-editor';

// [!mark text:9] [!note The same text as on the page that shows the diagram.]
const sprint = `kanban
  todo[To do]
    docs[Write the docs]@{ priority: 'High' }
    tests[Cover the importer]
  doing[In progress]
    fix[Fix the label overlap]@{ ticket: DS-12, assigned: 'Layla' }
  review[In review]
    login[Sign in with a link]@{ priority: 'Low', ticket: DS-9 }
  done[Done]`;

export default function EditPage() {
  // [!mark read:2] [!note Read on your server. The document is plain JSON, so it travels to the editor as a prop.]
  const read = fromMermaid(sprint);
  if (read.status !== 'ok') return <p>This text holds no kanban board.</p>;
  return (
    <div className='mx-auto w-full max-w-3xl p-8'>
      <SprintEditor initialDoc={read.doc} />
    </div>
  );
}
