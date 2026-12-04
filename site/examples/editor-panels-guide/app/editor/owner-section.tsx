'use client';

import { useCommand, useNode, useSelection } from '@drawsmith/react/edit';
import { InspectorSection } from '@/components/lineweight/editor/fields';
import { Input } from '@/components/lineweight/ui/input';

export function OwnerSection() {
  const { ids } = useSelection();
  const node = useNode(ids.length === 1 ? (ids[0] ?? '') : '');
  const patch = useCommand('patch');
  if (!node) return null;
  const owner = typeof node.meta?.owner === 'string' ? node.meta.owner : '';
  return (
    // [!mark section:12] [!note A section of yours, drawn in the inspector's own frame and type.]
    <InspectorSection title='Owner'>
      <form
        key={`${node.id}:${owner}`}
        onSubmit={event => {
          event.preventDefault();
          const value = new FormData(event.currentTarget).get('owner');
          // [!note Your own data goes under meta, which every reader and writer keeps.]
          patch.run({ id: node.id, set: { meta: { owner: String(value) } } });
        }}
      >
        <Input name='owner' defaultValue={owner} aria-label='Owner' />
      </form>
    </InspectorSection>
  );
}
