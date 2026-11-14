# Behaviours by choice

What a document can say is never optional: the format, the drawing and the commands that change it are the same for every editor and every program. How a person's hands change it can be: a handle, a ghost or a one-click convenience that some applications will not want is off until the host asks for it. A host asks by passing it in `extensions`, the one list of code attached to an editing session.

## Turning the connected copy on

`connectedCopy` makes a click (or a tap) on a node's connection point add a copy of the node beyond that side, connected to it, with its text field open; while the pointer is on a point, a faint ghost shows where the copy goes. Without it, a click on a point does nothing, and a drag from a point still draws a line.

Keep the list in a module constant. A changed list reaches a running editor in place (what was taken out is taken off, what was added is attached, the selection, history and view kept), but a new array on every render would be checked every render for nothing.

In the ready-made editor of the design system:

```tsx
import { connectedCopy, type EditorExtension } from '@drawsmith/react/edit';
import { Editor } from '@/components/editor/editor';

const EXTENSIONS: readonly EditorExtension[] = [connectedCopy];

export function Page({ doc }) {
  return <Editor defaultDoc={doc} extensions={EXTENSIONS} />;
}
```

In a bare `Canvas` (or on an `EditorRoot`, which hands it to every canvas inside):

```tsx
import { Canvas, connectedCopy, type EditorExtension } from '@drawsmith/react/edit';

const EXTENSIONS: readonly EditorExtension[] = [connectedCopy];

<Canvas store={store} extensions={EXTENSIONS} />
```

With no framework:

```ts
import { createDiagramStore } from '@drawsmith/core/edit';
import { connectedCopy, createEditor } from '@drawsmith/react/edit';

const store = createDiagramStore({ doc });
const session = createEditor(svg, { store, extensions: [connectedCopy] });

// Later, in place: off again, and on again.
session.setDefinitions({ extensions: [] });
session.setDefinitions({ extensions: [connectedCopy] });
```

## Answering a click on a connection point yourself

An extension is a function given the element, the store and a context, which returns what takes it off again. `ctx.onPortClick` calls its listener with a `PortClickRequest` (the node and point clicked as `from`, the `side`, the point on screen as `client` and on the canvas as `at`, and `input`, a pointer or a finger) once the press has ended, so the listener may change the document at once. `connectedCopy` is this, with `{ ghost: true }`:

```ts
import type { EditorExtension } from '@drawsmith/react/edit';

export const connectedCopy: EditorExtension = (_element, _store, ctx) =>
  ctx.onPortClick(
    click => {
      ctx.perform({
        type: 'command',
        name: 'addConnectedNode',
        args: { id: click.from.id, side: click.side, fromPort: click.from.port },
      });
    },
    { ghost: true }
  );
```

A picker instead of a copy: offer a choice at the point clicked, and make the chosen node there. Leave out `ghost`, since the copy it shows is not what the picker will make.

```ts
import type { EditorExtension } from '@drawsmith/react/edit';

const SHAPES = ['rect', 'diamond', 'ellipse'];

export const pickOnClick: EditorExtension = (element, _store, ctx) =>
  ctx.onPortClick(click => {
    const menu = element.ownerDocument.createElement('div');
    menu.setAttribute('role', 'menu');
    menu.style.cssText = `position:fixed;left:${click.client.x}px;top:${click.client.y}px`;
    for (const shape of SHAPES) {
      const item = element.ownerDocument.createElement('button');
      item.setAttribute('role', 'menuitem');
      item.textContent = shape;
      item.onclick = () => {
        menu.remove();
        ctx.perform({
          type: 'command',
          name: 'addConnectedNode',
          args: { id: click.from.id, side: click.side, fromPort: click.from.port, node: { shape } },
        });
      };
      menu.append(item);
    }
    element.ownerDocument.body.append(menu);
    (menu.firstElementChild as HTMLElement).focus();
  });
```

`addConnectedNode` asks the store's `canConnect` and says its reason when it refuses, opens the new node's text field once it is drawn, and brings it into view, whichever way it was run. Every listener is told of each click: two extensions that each add a node make two. In React, the session is also reached by `useEditorSession()`, whose `onPortClick` is the same.

## What else is by listening

These are raised only while someone listens, and with nobody listening do what they did before:

- **The context menu.** A right click, the ContextMenu key, Shift+F10 or a long press raises a `ContextMenuRequest` (`onContextMenu` on the session, `useContextMenu` in React); with nobody listening the browser's own menu opens.
- **A double click on empty canvas.** It raises a `DoubleClickRequest` (`onDoubleClick`, `useDoubleClick`); the design system's editor answers it by placing a shape there, unless `placeOnDoubleClick` is false.
- **A line dropped on empty canvas.** It raises a `NewNodeRequest` (`onNewNodeRequest`, `useNewNodeRequest`) whose `complete(node)` makes a node there, connected; the design system's editor answers it with its `NodePicker`. With nobody listening the drop does nothing.
