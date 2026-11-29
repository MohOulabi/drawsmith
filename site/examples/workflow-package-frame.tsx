'use client';

import { Builder } from './workflow-package';

// The builder above in a box of the page's own height, as a page gives the
// editor its room.
export function WorkflowPackageFrame() {
  return (
    <div className='workflow-package' style={{ height: 360 }}>
      <Builder />
    </div>
  );
}
