'use client';

import { Diagram } from '@drawsmith/react';
import outlines from './outlines.json';

export function Outlines() {
  return <Diagram doc={outlines} title='Solid, dashed and dotted' />;
}
