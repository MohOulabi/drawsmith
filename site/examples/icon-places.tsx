'use client';

import { builtinIconSet } from '@drawsmith/icons/all';
import { Diagram } from '@drawsmith/react';

// An icon and its label are one block. `iconPlace` says where the icon
// stands in it, and the node's `align` and `valign` place the block.
const doc = {
  version: 1,
  nodes: [
    // The default: the icon above the label, the block in the middle.
    { id: 'above', label: 'Above', icon: 'cart', x: 0, y: 0, w: 150, h: 110 },
    {
      id: 'before',
      label: 'Before',
      icon: 'cart',
      x: 180,
      y: 0,
      w: 150,
      h: 110,
      style: { iconPlace: 'before' },
    },
    {
      id: 'after',
      label: 'After',
      icon: 'cart',
      x: 360,
      y: 0,
      w: 150,
      h: 110,
      style: { iconPlace: 'after' },
    },
    // No label: the icon alone is the block.
    { id: 'alone', icon: 'cart', x: 540, y: 0, w: 110, h: 110 },
    // A tall node: the block stays together wherever alignment puts it.
    {
      id: 'top',
      label: 'Top left',
      icon: 'server',
      x: 0,
      y: 140,
      w: 150,
      h: 190,
      style: { align: 'left', valign: 'top' },
    },
    {
      id: 'middle',
      label: 'Middle',
      icon: 'server',
      x: 180,
      y: 140,
      w: 150,
      h: 190,
    },
    {
      id: 'bottom',
      label: 'Bottom right',
      icon: 'server',
      x: 360,
      y: 140,
      w: 150,
      h: 190,
      style: { align: 'right', valign: 'bottom', iconPlace: 'before' },
    },
    // Words read from the right: `before` is on their right.
    {
      id: 'rtl',
      label: 'قاعدة البيانات',
      icon: 'database',
      x: 540,
      y: 140,
      w: 190,
      h: 190,
      style: { iconPlace: 'before' },
    },
  ],
  edges: [],
};

export function IconPlaces() {
  return (
    <Diagram doc={doc} icons={builtinIconSet} title='Where an icon stands' />
  );
}
