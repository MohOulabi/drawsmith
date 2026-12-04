'use client';

import { useState } from 'react';
import { FlowEditor } from './permissions/app/review/flow-editor';
import type { Role } from './permissions/lib/session';

/** The permissions guide's editor, with the role the server would give
 *  chosen on the page. */
export function PermissionsLive() {
  const [role, setRole] = useState<Role>('editor');
  return (
    <>
      <fieldset className='example-controls'>
        <legend className='sr-only'>Signed in as</legend>
        <button
          type='button'
          aria-pressed={role === 'editor'}
          onClick={() => setRole('editor')}
        >
          An editor
        </button>
        <button
          type='button'
          aria-pressed={role === 'viewer'}
          onClick={() => setRole('viewer')}
        >
          A viewer
        </button>
      </fieldset>
      <FlowEditor role={role} />
    </>
  );
}
