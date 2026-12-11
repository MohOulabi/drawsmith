'use client';

import { MONO_FONT_SET } from '@drawsmith/core/font-set/mono';
import { Diagram } from '@drawsmith/react';
import services from './services.json';

export function Services() {
  return (
    <Diagram
      doc={services}
      title='Checkout services'
      fontSet={MONO_FONT_SET} // [!mark set] [!note Labels with style font mono are measured and drawn in Cascadia Mono. Every other label stays in Fustat.]
    />
  );
}
