import { Diagram } from '@drawsmith/react';

// [!mark text:9]
const releases = `timeline
  title Releases this year
  section Beta
    March : Private beta : First ten teams
    May : Public beta
  section Launch
    July : Version 1.0 : Pricing page
    : Status page
    October : Version 1.1`;

export default function Home() {
  return (
    <div className='mx-auto w-full max-w-3xl p-8'>
      {/* [!mark diagram] */}
      <Diagram source={releases} title='Releases this year' colors='system' />
    </div>
  );
}
