/** The jobs the keys page groups the default bindings by. */
export type KeyJob =
  | 'history'
  | 'session'
  | 'tools'
  | 'walk'
  | 'move'
  | 'resize'
  | 'connect'
  | 'change'
  | 'arrange'
  | 'host'
  | 'rows'
  | 'mindmap';

/** Each job's heading and sentence, in the order the page shows them.
 *  Every binding is given one of them, a command that no switch governs
 *  the arrange group and any other session action the session group, so
 *  none is left out. */
export const KEY_JOBS: readonly { id: KeyJob; title: string; about: string }[] =
  [
    {
      id: 'history',
      title: 'Undo and redo',
      about: 'Each key below is one step back or forward in the history.',
    },
    {
      id: 'session',
      title: 'Selecting, the view and the menu',
      about:
        'The editing session’s own actions: what is selected, the context menu, the view and a copied style.',
    },
    {
      id: 'tools',
      title: 'Tools',
      about:
        'One letter chooses a tool. While one node is selected, a typed letter edits its text instead.',
    },
    {
      id: 'walk',
      title: 'Walking the diagram',
      about:
        'Alt with a key moves the selection from element to element, so the keyboard reaches everything a pointer does.',
    },
    {
      id: 'move',
      title: 'Moving and arranging',
      about:
        'Governed by the move switch. The arrows move by one unit, or one grid cell with the grid on, and a run of presses is one undo step.',
    },
    {
      id: 'resize',
      title: 'Resizing',
      about: 'Governed by the resize switch.',
    },
    {
      id: 'connect',
      title: 'Connecting',
      about: 'Governed by the connect switch and asked of canConnect.',
    },
    {
      id: 'change',
      title: 'Deleting',
      about: 'Governed by the delete switch.',
    },
    {
      id: 'arrange',
      title: 'Grouping, order and state',
      about:
        'Governed by no switch: they add, group, reorder or set a state, and read-only turns them off.',
    },
    {
      id: 'host',
      title: 'Actions a host answers',
      about:
        'Bound to a name the host listens for with useKeyAction. With nobody listening the key is left to the browser.',
    },
    {
      id: 'rows',
      title: 'On a row of a table or a class',
      about:
        'Bound only while a row is selected, by a click on a row of the selected box or Alt+Enter into it. They win over the keys above there, and Escape goes back to the box. Changing rows is governed by the text switch.',
    },
    {
      id: 'mindmap',
      title: 'In a mind map',
      about:
        'Bound only while the diagram is a mind map, where Tab and the arrows build and walk the tree.',
    },
  ];
