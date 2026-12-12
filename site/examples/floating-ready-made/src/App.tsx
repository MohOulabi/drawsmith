import { coerceDoc, type DiagramDoc } from '@drawsmith/core';
import { pngExporter } from '@drawsmith/export/browser';
import { useRef, useState } from 'react';
import { BarButton } from '@/components/lineweight/editor/bar-button';
import { Editor } from '@/components/lineweight/editor/editor';
import { HoverCard } from '@/components/lineweight/editor/hover-card';
import { SelectionBar } from '@/components/lineweight/editor/selection-bar';
import orderFlow from './order-flow.json';

const ORDER_FLOW = coerceDoc(orderFlow).doc;

export default function App({ doc = ORDER_FLOW }: { doc?: DiagramDoc }) {
  const [state, setState] = useState('Saved');
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  function save(changed: DiagramDoc) {
    setState('Saving');
    clearTimeout(timer.current);
    timer.current = setTimeout(async () => {
      try {
        const response = await fetch('/api/diagram', {
          method: 'PUT',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(changed),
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
        defaultDoc={doc}
        onChange={(changed, { source }) => {
          if (source !== 'layout') save(changed);
        }}
        fileName='Order flow'
        fileState={state}
        exporters={defaults => [...defaults, pngExporter()]}
        // [!mark parts:28]
        selectionBar={
          <SelectionBar
            actions={(subject, defaults) => (
              <>
                {defaults}
                {subject === 'node' ? (
                  <BarButton
                    label='Ask for a review'
                    tooltip='above' // [!note Its tooltip opens above the bar, as the tooltips of the bar's own buttons do.]
                    onClick={() => alert('Review asked for.')}
                  >
                    Review
                  </BarButton>
                ) : null}
              </>
            )}
          />
        }
        hoverCard={
          <HoverCard
            render={card => (
              <p>
                {card.element.label || card.element.id}
                {card.kind === 'node' && card.element.link ? ' links out' : ''}
              </p>
            )}
          />
        }
        pressToPan // [!note Leaves the wheel to the page until someone presses the canvas. A full-page editor drops it.]
      />
    </div>
  );
}
