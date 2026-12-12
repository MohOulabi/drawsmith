import { Canvas, EditorRoot } from '@drawsmith/react/edit';
import { useRef } from 'react';
import { Inspector } from './editor/inspector';
import { NodeMenu } from './editor/node-menu';
import { Toolbar } from './editor/toolbar';
import orderFlow from './order-flow.json';

export default function App() {
  // [!note Rename in the menu puts focus in this field.]
  const labelField = useRef<HTMLInputElement>(null);
  return (
    // [!mark root:2] [!note Only scopes the example on the docs page. In your app it can go.]
    <div className='kit-shadcn flex flex-col gap-2'>
      <EditorRoot defaultDoc={orderFlow}>
        <Toolbar />
        <Canvas
          className='rounded-lg border'
          style={{ height: 380 }}
          colors='system'
          pressToPan // [!note Leaves the mouse wheel to the page until someone presses the canvas.]
        />
        <NodeMenu labelField={labelField} />
        <Inspector labelField={labelField} />
      </EditorRoot>
    </div>
  );
}
