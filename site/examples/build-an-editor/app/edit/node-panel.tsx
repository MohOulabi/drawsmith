'use client';

import {
  useCommand,
  useNode,
  useSelection,
  useStyle,
} from '@drawsmith/react/edit';

export function NodePanel() {
  // [!mark selected:2] [!note Re-renders only when the selection, or that one stage, changes.]
  const { ids } = useSelection();
  const node = useNode(ids.length === 1 ? (ids[0] ?? '') : '');
  const { values, palette, paletteNames, setStyle } = useStyle();
  const relabel = useCommand('relabel');

  if (!node) return <p className='mt-2'>Select one stage to change it.</p>;

  return (
    <div className='mt-2 flex flex-wrap items-center gap-2'>
      {/* [!mark label:15] [!note A new key resets the field when another stage is chosen or its label changes elsewhere.] */}
      <form
        key={`${node.id}:${node.label ?? ''}`}
        onSubmit={event => {
          event.preventDefault();
          const label = new FormData(event.currentTarget).get('label');
          relabel.run({ id: node.id, label: String(label) }); // [!note One undo step, as typing on the canvas is.]
        }}
      >
        <input
          name='label'
          defaultValue={node.label ?? ''}
          aria-label='Label'
        />
        <button type='submit'>Rename</button>
      </form>
      {/* [!mark colour:10] */}
      {palette.map(key => (
        <button
          key={key}
          type='button'
          aria-pressed={values.color === key}
          onClick={() => setStyle({ color: key })} // [!note Colours the selection, as one undo step.]
        >
          {paletteNames[key]}
        </button>
      ))}
    </div>
  );
}
