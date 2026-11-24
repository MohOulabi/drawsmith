'use client';

import { builtinIconSet } from '@drawsmith/icons/all';
import { Diagram } from '@drawsmith/react';

// How an icon is drawn is the node's style: its size, its colour and the
// gap between it and the label. A shape that draws no icon, such as a text
// element, leaves the node's icon unread.
const doc = {
  version: 1,
  direction: 'LR',
  nodes: [
    { id: 'plain', label: 'As the theme draws it', icon: 'database' },
    {
      id: 'large',
      label: 'Larger, further apart',
      icon: 'database',
      style: { iconSize: 44, iconGap: 14 },
    },
    {
      id: 'coloured',
      label: 'In a colour of its own',
      icon: 'database',
      style: { color: 'slate', iconColor: 'rose' },
    },
    {
      id: 'diamond',
      label: 'In a diamond',
      icon: 'key',
      shape: 'diamond',
    },
    // A text element draws words alone, so this icon is not drawn.
    { id: 'words', label: 'Words alone', icon: 'database', shape: 'text' },
  ],
  edges: [
    { id: 'a', from: 'plain', to: 'large' },
    { id: 'b', from: 'large', to: 'coloured' },
    { id: 'c', from: 'coloured', to: 'diamond' },
  ],
};

export function IconStyles() {
  return <Diagram doc={doc} icons={builtinIconSet} title='Icon settings' />;
}
