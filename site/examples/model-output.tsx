import { coerceDoc } from '@drawsmith/core';
import { validateDoc } from '@drawsmith/core/validate';
import { StaticDiagram } from '@drawsmith/react/server';

// What a model wrote, mistakes and all: an edge written as text, a shape
// it made up, a colour as a word, and `source` for `from`.
const reply = `{
  "nodes": [
    { "id": "ask", "label": "Ask a question", "shape": "pill" },
    { "id": "answer", "label": "Answer it", "style": { "color": "blue" } }
  ],
  "edges": ["ask -> answer", { "source": "answer", "to": "ask" }]
}`;

// Strict validation says what is wrong. coerceDoc repairs what it can and
// says what it changed, so the page can draw something and show both.
export function ModelOutput() {
  const json: unknown = JSON.parse(reply);
  const strict = validateDoc(json);
  const { doc, notes } = coerceDoc(json);
  return (
    <div>
      <StaticDiagram doc={doc} title='The repaired document' />
      <h3 className='example-subhead'>validateDoc found</h3>
      <ul className='example-list'>
        {strict.ok ? (
          <li>nothing</li>
        ) : (
          strict.issues.map(issue => (
            <li key={`${issue.path} ${issue.code}`}>
              <code>{issue.code}</code> at{' '}
              <code>{issue.path || 'the document'}</code>
            </li>
          ))
        )}
      </ul>
      <h3 className='example-subhead'>coerceDoc changed</h3>
      <ul className='example-list'>
        {notes.map(note => (
          <li key={`${note.path} ${note.code}`}>
            <code>{note.code}</code> at{' '}
            <code>{note.path || 'the document'}</code>
          </li>
        ))}
      </ul>
    </div>
  );
}
