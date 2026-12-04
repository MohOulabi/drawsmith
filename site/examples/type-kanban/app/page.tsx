import { Diagram } from '@drawsmith/react';

// [!mark text:9]
const sprint = `kanban
  todo[To do]
    docs[Write the docs]@{ priority: 'High' }
    tests[Cover the importer]
  doing[In progress]
    fix[Fix the label overlap]@{ ticket: DS-12, assigned: 'Layla' }
  review[In review]
    login[Sign in with a link]@{ priority: 'Low', ticket: DS-9 }
  done[Done]`;

export default function Home() {
  return (
    <div className='mx-auto w-full max-w-3xl p-8'>
      {/* [!mark diagram] */}
      <Diagram source={sprint} title='Sprint board' colors='system' />
    </div>
  );
}
