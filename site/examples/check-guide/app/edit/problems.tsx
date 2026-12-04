'use client';

import { runRules } from '@drawsmith/core';
import { useDoc, useSelection } from '@drawsmith/react/edit';
import { RULES } from '../../lib/rules';

export function Problems() {
  // [!mark run:2] [!note The diagram as it is now. This renders again after every change.]
  const { doc } = useDoc();
  const findings = runRules(doc, RULES);
  const { select } = useSelection();
  if (findings.length === 0) return <p className='mt-2'>No problems found.</p>;
  return (
    // [!mark list:14]
    <ul className='mt-2'>
      {findings.map(finding => {
        // [!note A path such as nodes[3] names the stage, so a click selects it.]
        const index = Number(/^nodes\[(\d+)\]/.exec(finding.path)?.[1]);
        const node = doc.nodes[index];
        return (
          <li key={`${finding.rule}:${finding.path}`}>
            <button type='button' onClick={() => node && select([node.id])}>
              {finding.message}
            </button>
          </li>
        );
      })}
    </ul>
  );
}
