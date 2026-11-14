import Link from 'next/link';
import { BetaNote, Masthead } from '~/components/docs-frame';

export default function NotFound() {
  return (
    <>
      <Masthead />
      <BetaNote />
      <main id='main' className='home'>
        <h1>No page here</h1>
        <p className='lead'>
          The address may be old, or the page may have moved while the docs are
          before version 1.
        </p>
        <div className='home-links'>
          <Link className='button-link primary' href='/docs'>
            Go to the docs
          </Link>
          <Link className='button-link' href='/'>
            Go home
          </Link>
        </div>
      </main>
    </>
  );
}
