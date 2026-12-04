'use client';

import {
  stepLabel,
  useCommand,
  useHistory,
  useLabels,
  useTool,
} from '@drawsmith/react/edit';

export function Toolbar() {
  const { tool, tools, setTool } = useTool();
  const duplicate = useCommand('duplicate');
  const remove = useCommand('deleteElements');
  const { undoSteps } = useHistory();
  const labels = useLabels();
  const last = undoSteps[0];
  return (
    <div className='mb-2 flex flex-wrap items-center gap-2'>
      {/* [!mark tools:11] [!note Each tool's name comes from the dictionary in force.] */}
      {tools.map(t => (
        <button
          key={t.name}
          type='button'
          aria-pressed={tool === t.name}
          disabled={!t.enabled}
          onClick={() => setTool(t.name)}
        >
          {t.label}
        </button>
      ))}
      {/* [!mark commands:14] */}
      <button
        type='button'
        onClick={() => duplicate.run()}
        disabled={!duplicate.enabled}
      >
        {duplicate.label}
      </button>
      <button
        type='button'
        onClick={() => remove.run()}
        disabled={!remove.enabled}
      >
        {remove.label}
      </button>
      {/* [!mark last:3] [!note The newest undo step, named in the dictionary's words.] */}
      <span role='status'>
        {last ? `Último paso: ${stepLabel(last.name, labels)}` : ''}
      </span>
    </div>
  );
}
