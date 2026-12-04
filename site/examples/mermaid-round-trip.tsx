import { fromMermaid } from '@drawsmith/core/mermaid';
import { toMermaid } from '@drawsmith/core/mermaid/write';
import { StaticDiagram } from '@drawsmith/react/server';

// Mermaid with things the document cannot hold: a click callback and a
// link length.
const source = `flowchart LR
  order[Order] ---> pack[Pack it]
  pack --> ship[Ship it]
  click ship call track()`;

// Read it, say what was left out, write it back and say what that lost.
export function MermaidRoundTrip() {
  const read = fromMermaid(source);
  if (read.status !== 'ok') return <p>Not read: {read.status}</p>;
  const written = toMermaid(read.doc);
  return (
    <div>
      <StaticDiagram source={written.text} title='Read and written back' />
      <h3 className='mt-4 mb-2 text-sm font-semibold'>Reading said</h3>
      <ul className='list-disc ps-5 text-sm'>
        {read.warnings.map(w => (
          <li key={`${w.line}:${w.column} ${w.code}`}>
            <code>{w.code}</code> at line {w.line}, column {w.column}
          </li>
        ))}
      </ul>
      <h3 className='mt-4 mb-2 text-sm font-semibold'>Writing said</h3>
      <ul className='list-disc ps-5 text-sm'>
        {written.warnings.length ? (
          written.warnings.map(w => (
            <li key={w.code}>
              <code>{w.code}</code>
            </li>
          ))
        ) : (
          <li>nothing: the document fits Mermaid whole</li>
        )}
      </ul>
    </div>
  );
}
