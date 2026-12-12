'use client';

import { Canvas, EditorRoot } from '@drawsmith/react/edit';
import orderFlow from './order-flow.json';

/** How far each side's arrow is turned from pointing up. */
const OUT = { top: 0, right: 90, bottom: 180, left: 270 } as const;

export function OrderEditor() {
  return (
    <EditorRoot defaultDoc={orderFlow}>
      <Canvas style={{ height: 420 }} colors='system' pressToPan>
        {/* [!mark handles:21] [!note Drawn about its own middle, in screen pixels, at every zoom.] */}
        <Canvas.ResizeHandles>
          {handle => {
            const size = handle.touch ? 16 : 10; // [!note A finger gets a larger handle.]
            return (
              <rect
                x={-size / 2}
                y={-size / 2}
                width={size}
                height={size}
                rx={3}
                fill={
                  handle.hovered || handle.pressed
                    ? 'var(--drawsmith-selection)'
                    : 'var(--drawsmith-background)'
                }
                stroke='var(--drawsmith-selection)'
                strokeWidth={1.5}
              />
            );
          }}
        </Canvas.ResizeHandles>
        {/* [!mark points:13] */}
        <Canvas.ConnectPoints>
          {point =>
            point.port in OUT ? (
              <path
                d='M0 -6L5 4H-5Z'
                transform={`rotate(${OUT[point.port as keyof typeof OUT]})`}
                fill='var(--drawsmith-selection)'
              />
            ) : (
              point.default // [!note A port your own shape names keeps the library's look.]
            )
          }
        </Canvas.ConnectPoints>
        {/* [!mark off:1] */}
        <Canvas.RotateHandle show={false} />
      </Canvas>
    </EditorRoot>
  );
}
