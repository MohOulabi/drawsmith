import { Diagram } from '@drawsmith/react';
import { getPositions, getServices } from './from-your-data/lib/services-api';
import { servicesToDiagram } from './from-your-data/lib/to-diagram';

/** The services page as the example's page draws it, read when the site is
 *  built. In an app the page reads the API on every visit. */
export async function FromYourDataShown() {
  const rows = await getServices();
  const positions = await getPositions();
  return (
    <div>
      <p className='example-subhead'>Laid out for you</p>
      <Diagram
        doc={servicesToDiagram(rows)}
        title='Our services'
        colors='system'
      />
      <p className='example-subhead'>Where you placed them</p>
      <Diagram
        doc={servicesToDiagram(rows, positions)}
        title='Our services, as placed'
        colors='system'
      />
    </div>
  );
}
