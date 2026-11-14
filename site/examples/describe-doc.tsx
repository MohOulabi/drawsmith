import { coerceDoc, describeDoc } from '@drawsmith/core';
import { StaticDiagram } from '@drawsmith/react/server';
import checkout from './checkout.drawsmith.json';

// What a screen reader hears for a diagram: its kind and size in one
// sentence, then what it holds in reading order.
export function DescribeDoc() {
  const doc = coerceDoc(checkout).doc;
  const description = describeDoc(doc);
  return (
    <div>
      <StaticDiagram doc={doc} title='Checkout' />
      <h3 className='example-subhead'>{description.summary}</h3>
      <ol className='example-list'>
        {description.lines.map(line => (
          <li key={line}>{line}</li>
        ))}
      </ol>
    </div>
  );
}
