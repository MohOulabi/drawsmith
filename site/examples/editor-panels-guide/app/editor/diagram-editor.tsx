'use client';

import type { DiagramDoc } from '@drawsmith/core';
import { pngExporter } from '@drawsmith/export/browser';
import { useRef, useState } from 'react';
import { Editor } from '@/components/lineweight/editor/editor';
import {
  Inspector,
  InspectorSections,
} from '@/components/lineweight/editor/inspector';
import { OwnerSection } from './owner-section';
import { RailStamps } from './rail-stamps';
import { TEMPLATES } from './templates';

export function DiagramEditor({ initialDoc }: { initialDoc: DiagramDoc }) {
  const [state, setState] = useState('Saved');
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  function save(doc: DiagramDoc) {
    setState('Saving');

    clearTimeout(timer.current);
    timer.current = setTimeout(async () => {
      try {
        const response = await fetch('/api/diagram', {
          method: 'PUT',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(doc),
        });
        setState(response.ok ? 'Saved' : 'Not saved');
      } catch {
        setState('Not saved');
      }
    }, 500);
  }

  return (
    <div style={{ height: 700 }}>
      <Editor
        defaultDoc={initialDoc}
        onChange={(doc, { source }) => {
          if (source !== 'layout') save(doc);
        }}
        fileName='Order flow'
        fileState={state}
        exporters={defaults => [...defaults, pngExporter()]}
        // [!mark regions:2] [!note false leaves a part out, so the canvas has its room.]
        lists={false}
        minimap={false}
        // [!mark slots:9]
        railItems={<RailStamps />}
        panels={
          <Inspector>
            <OwnerSection />
            <InspectorSections />
          </Inspector>
        }
        templates={TEMPLATES}
        placeOnDoubleClick='text' // [!note A double click on empty canvas starts a text element there.]
        pressToPan // [!note Leaves the wheel to the page until someone presses the canvas. A full-page editor drops it.]
      />
    </div>
  );
}
