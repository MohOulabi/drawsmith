import Link from 'next/link';
import { BetaNote, Masthead } from '~/components/docs-frame';

/* For now the home page says what Drawsmith is and where to go; the
   landing page takes its place later. */
export default function Home() {
  return (
    <>
      <Masthead />
      <BetaNote />
      <main id='main' className='home'>
        <h1>Diagrams a model can write and people can edit</h1>
        <p className='lead'>
          Drawsmith draws flowcharts, sequence, class, ER and state diagrams,
          mind maps and more as plain SVG, from Mermaid or from its own JSON
          document, in the browser and on a server.
        </p>
        <p className='lead'>
          Show a diagram in React with one component, or give people an editor
          built from the same parts.
        </p>
        <div className='home-links'>
          <Link className='button-link primary' href='/docs'>
            Read the docs
          </Link>
          <Link
            className='button-link'
            href='/docs/start/editing#the-ready-made-editor'
          >
            Try the editor
          </Link>
        </div>
      </main>
    </>
  );
}
