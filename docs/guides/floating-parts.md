# Floating parts

A floating part is something of your own that sits by what is drawn on the editor's canvas: a small bar of actions above the selection, a card beside the element under the pointer, an "add next step" button by a selected step. It has to stay by its element while the view pans and zooms, while the element is dragged, resized or laid out again, and while a tidy glides it to a new place, and it has to stay inside the canvas.

The engine does not draw these parts. It gives one hook that places them, `useAnchor` from `@drawsmith/react/edit`, and the design system has two ready parts built on it that you can copy and change.

## Placing your own

`useAnchor` takes what the part sits by and gives a `ref` for the part's element:

```tsx
import { useAnchor, useSelection } from '@drawsmith/react/edit';

function SelectionNote() {
  const { ids } = useSelection();
  const anchor = useAnchor({
    by: 'selection',
    side: 'top',
    gap: 32,
    hideWhileEditing: true,
  });
  return (
    <div ref={anchor.ref} className='selection-note'>
      {ids.length} selected
    </div>
  );
}
```

Put it inside the same `EditorRoot` as the `Canvas`, in a box with `position: relative` round both (or in the design system's portal, as its parts are):

```tsx
<EditorRoot defaultDoc={doc}>
  <div style={{ position: 'relative' }}>
    <Canvas />
    <SelectionNote />
  </div>
</EditorRoot>
```

The hook sets the element to `position: absolute` at its offset parent's top-left corner and moves it with `transform`. It does this outside React whenever the view, the drawing or the selection changes, so panning, zooming and dragging render nothing: the hook's value changes only when the part changes side, shows or hides. While what it sits by is not drawn, or is wholly out of view, the element is hidden with `visibility: hidden`.

### Options

| Option | What it does | Default |
| --- | --- | --- |
| `by` | `'selection'` (the box round every selected element that is drawn), `{ id }` (one node, frame, line, or a group by what it holds), or `null` to hide the part. | |
| `side` | `top`, `bottom`, `start` or `end`. `start` and `end` follow the direction the part reads in. Without room there, the part takes the opposite side; without room on either (a selection larger than the view) it stays on this side, inside the canvas. | `top` |
| `gap` | Screen pixels between the box and the part. The editor draws handles and connection points up to about 28 px outside a selected or hovered node, so a part that must not cover them takes 32. | `8` |
| `inset` | Screen pixels the part keeps from the canvas's edges. | `8` |
| `hideWhileEditing` | Hides the part while a press moves something (a drag, a resize, a bend, a new line, the selection rectangle), while a text field is open and while a node is being placed, and shows it again when that ends. | `false` |

The value it returns is `{ ref, side }`, where `side` is the side the part sits on now, or `null` while it is hidden.

Across the side it sits on, the part is centred on the part of the box that is in view. After a tidy or an auto layout it glides from its old place to its new one with the drawing, and under reduced motion it moves at once. `Overlay.dragging`, which the hook reads, is there for a part that wants to know about drags itself.

Each canvas places its own parts: a page with several editors gives each its own `EditorRoot`, and a part follows the canvas of the root it is inside.

## The two ready parts

The design system (`registry/`) has two parts on this hook: `selection-bar` and `hover-card`. The editor shell draws neither until asked:

```tsx
<Editor defaultDoc={doc} selectionBar hoverCard />
```

`selectionBar` and `hoverCard` each take `true` for the registry's part, or an element of your own in its place. Both are drawn into the shell's portal, so they keep the editor's theme and direction.

**`SelectionBar`** floats above the selection, 32 px off so it never covers a handle, below it when there is no room above. It holds the colour (the colour field's choices in a popover: the fill of nodes, the line of an edge), a connected node for one node, reverse and clear bends for one line, align and group for several, duplicate and delete, and a button that opens the context menu's rows. Every action is a command through `useCommand`, off when the editor's policy says no, with its keys in its tooltip; each is one undo step. It is not drawn in a read-only editor. To add buttons of your own, or replace the bar's, pass it as the shell's `selectionBar` with `actions(subject, defaults)`: return `defaults` beside `BarButton`s of your own (with `tooltip='above'`, so they join the bar's arrow keys) to add to them, or only your own to replace them. `subject` is `node`, `edge` or `many` (several elements, or one group or frame).

**`HoverCard`** appears beside an element after the pointer rests on it for half a second (`delay`), 32 px below it so it never covers a connection point. By default it shows the element's name, its kind and, when it has one, its link. `render(card)` shows your own content for it, where `card` is `{ kind, element }`. The pointer can travel from the element into the card to follow a link; the card goes when the pointer leaves, when a press starts anywhere else, and on Escape. It appears in a read-only editor too.

## Keyboard

Neither part is a stop on Tab's way through the editor: the canvas stays one tab stop. While either is on, the shell binds Alt+F10 (the host action `focusFloating`, which you can bind to other keys through `bindings`): from the canvas it moves focus to the bar, pressed again to the card, and then back to the canvas. In the bar the arrow keys move between buttons, mirrored in a right-to-left editor, and Enter or Space runs one. Escape goes back to the canvas from either part.

The hover card also appears for an element the keyboard walk reached (Alt+. and the other walk keys), after the same delay.

A part of your own can join this order through `FloatingHostContext` in the registry's `floating.ts`: `useFloatingPart({ order, element, focus })`. The workflow example's "add next step" button does, and binds Alt+F10 itself, since it uses neither of the shell's parts.

## Touch and motion

The selection bar appears for a selection made by a tap, as for one made by a click, and stands further off (44 px) while the last pointer was a finger, since handles are drawn larger then. The hover card never appears for a finger: there is no resting pointer.

Both appear with an opacity change only, and with none under reduced motion. Nothing else about them moves, except gliding with the drawing after a tidy.

## Zoomed out, and large diagrams

The bar follows the selection's box at every zoom. The card does not appear for an element drawn smaller than 5 px across, where the far drawing merges nodes into one shape and elements cannot be told apart (`CARD_SMALLEST`).

Following the view costs one placement per frame whatever the diagram's size: the gallery's check pans 2,000 nodes with the bar shown and holds the frame time under 16.7 ms.

## What it does not do

- The hook works in the editor only. The viewer, `<Diagram>`, has no session for it to read: placing a part by an element there would need the viewer to hand out its view and the element under the pointer, which it does not do today.
- A part is placed by its box, not by an element's outline: a card beside a diamond sits by the diamond's box.
- The shell has no region for these parts in its F6 order: they come and go with the selection, so they are reached by their own key instead.
