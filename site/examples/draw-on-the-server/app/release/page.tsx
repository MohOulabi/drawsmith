import { prepareDiagram } from '@drawsmith/react/server';
import { releaseFlow } from '../../lib/release-flow';
import { ReleaseFlow } from './release-flow';

export default async function ReleasePage() {
  // [!mark prepare] [!note The drawing is plain JSON, so it travels to the browser as a prop.]
  const prepared = await prepareDiagram({ source: releaseFlow });
  return (
    <div className='mx-auto w-full max-w-3xl p-8'>
      <ReleaseFlow prepared={prepared} />
    </div>
  );
}
