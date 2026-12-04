import { ServerDiagram } from '@drawsmith/react/server';
import { releaseFlow } from '../lib/release-flow';

export default function Home() {
  return (
    <div className='mx-auto w-full max-w-3xl p-8'>
      {/* [!mark server] [!note Drawn on your server. The browser adds pan, zoom and the keyboard and draws nothing again.] */}
      <ServerDiagram source={releaseFlow} title='Releasing' colors='system' />
    </div>
  );
}
