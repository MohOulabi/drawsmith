// Diagrams in the flow of a long page, sized by their own content, to show
// that the page scrolls over them as over an image.
import type { DiagramDoc } from '@drawsmith/core';
import { builtinIconSet } from '@drawsmith/icons/all';
import { Diagram } from '@drawsmith/react';
import { type CSSProperties, useState } from 'react';
import { SAMPLES } from './samples';

function text(id: string): string {
  const found = SAMPLES.find(s => s.id === id)?.text;
  return typeof found === 'string' ? found : '';
}

const SMALL = `flowchart LR
  req[Request] --> cache{In cache?}
  cache -->|yes| hit[Serve cached copy]
  cache -->|no| origin[Ask the origin]
  origin --> store[Store for ten minutes]
  store --> hit`;

/** Steps a reader can choose: a label long enough to run over two lines,
 *  and one with an icon before it. */
const STEPS: DiagramDoc = {
  version: 1,
  direction: 'LR',
  nodes: [
    { id: 'forgot', label: 'Send the customer a link to reset their password' },
    {
      id: 'mail',
      label: 'Email sent',
      icon: 'mail',
      style: { iconPlace: 'before' },
    },
  ],
  edges: [{ id: 'sent', from: 'forgot', to: 'mail' }],
};

/** Boxes that take the size of what they hold, each with a diagram that
 *  is drawn in it from the start: the box round it, and a wrapper or none. */
const SHRINKS: [string, CSSProperties, CSSProperties | null][] = [
  ['inline-block', {}, { display: 'inline-block' }],
  ['flex item', { display: 'flex' }, null],
  ['grid column', { display: 'grid', gridTemplateColumns: 'auto 1fr' }, null],
  ['float', { display: 'flow-root' }, { float: 'left' }],
];

/** The steps, each a button that says which was chosen. */
function Steps() {
  const [chosen, setChosen] = useState('nothing yet');
  return (
    <>
      <Diagram
        doc={STEPS}
        className='inline steps'
        icons={builtinIconSet}
        onNodeClick={(id, node) => setChosen(node.label ?? id)}
      />
      <p className='chosen'>Chosen: {chosen}</p>
    </>
  );
}

export function Article() {
  return (
    <article className='article' id='in-a-page'>
      <p className='eyebrow'>In a page</p>
      <h2>How an order travels</h2>
      <p>
        Most of a shop's complexity hides between the moment a customer presses
        the button and the moment a parcel leaves the warehouse. The steps are
        simple on their own; it is the number of them, and the ways each can
        fail, that make the whole hard to hold in one's head. A picture helps,
        so long as it reads at the size of the column it sits in.
      </p>
      <p>
        Start with the cache in front of every product page. It answers most
        requests on its own, and only asks the origin when it has nothing fresh
        to give.
      </p>
      <Diagram source={SMALL} className='inline' icons={builtinIconSet} />
      <p>
        The checkout is where the branches multiply. A cart can be empty, a
        customer may or may not be signed in, a card can be declined and tried
        again, and stock can run out between the summary and the reservation.
        Each of those paths needs a screen and a message, and each needs a test.
      </p>
      <p>
        Scroll past the next diagram with a trackpad or a wheel: the page keeps
        moving, because a diagram that already fits has nowhere to go. Pinch, or
        hold Ctrl or Cmd, to zoom into it; once it is larger than its box, a
        swipe over it pans it instead.
      </p>
      <Diagram
        source={text('checkout')}
        className='inline'
        icons={builtinIconSet}
      />
      <p>
        Behind the shop runs the platform: a load balancer, a cluster with its
        namespaces, the databases and queues the services share, and the
        monitoring that watches all of it. Nested boxes say what runs where
        without a word of prose.
      </p>
      <p>
        None of these pictures was positioned by hand. Each is a few lines of
        text that a person or a model wrote, laid out when the page opened, and
        drawn with the same fonts its labels were measured with.
      </p>
      <Diagram source={text('k8s')} className='inline' icons={builtinIconSet} />
      <p>
        A diagram can also be a set of choices. Each step below is a button:
        click one, or reach it with Tab and press Enter, and the line under it
        says which.
      </p>
      <Steps />
      <p>
        A diagram also sits in a box that takes the size of what it holds, as an
        image would: inside an inline block, as a flex item and a grid column
        given no width, and floated.
      </p>
      {SHRINKS.map(([name, outer, inner]) => (
        <div key={name} className='shrinks' data-box={name} style={outer}>
          {inner ? (
            <div style={inner}>
              <Diagram source={SMALL} icons={builtinIconSet} />
            </div>
          ) : (
            <Diagram source={SMALL} icons={builtinIconSet} />
          )}
        </div>
      ))}
      <p>
        Each diagram takes the height its drawing needs at the column's width,
        never more than its natural size, and this page caps that height so a
        tall one like this is drawn smaller to fit. The height is set before the
        page paints, so nothing below it jumps when the diagram appears.
      </p>
      <p>
        That is the whole trick: the diagram behaves like an image until the
        reader asks it to be more. The rest of this page is here only so there
        is something to scroll.
      </p>
      {['a', 'b', 'c', 'd'].map(key => (
        <p key={key} className='filler'>
          The warehouse picks orders in waves, grouping those that share an
          aisle so a picker walks less. Labels print as the wave closes,
          carriers collect twice a day, and anything that misses the second
          collection waits for the morning. Returns come back through the same
          door and are checked, restocked or written off within a day.
        </p>
      ))}
    </article>
  );
}
