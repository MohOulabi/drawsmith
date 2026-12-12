'use client';

import { Diagram } from '@drawsmith/react';
import { useRef, useState } from 'react';
import { type Read, readDiagram, type Said } from './read-diagram';
import { SAMPLES } from './samples';
import { type Written, writeDiagram } from './write-diagram';

function saveFile(text: string, type: string, name: string) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function Warnings({ list }: { list: Said[] }) {
  if (!list.length) return <p className='text-sm'>Nothing was lost.</p>;
  return (
    <ul className='list-disc pl-5 text-sm'>
      {list.map(w => (
        <li key={`${w.code} ${w.where} ${w.message}`}>
          <code>{w.code}</code> {w.where ? `(${w.where}) ` : ''}
          {w.message}
        </li>
      ))}
    </ul>
  );
}

const BUTTON = 'rounded-md border border-neutral-400 px-3 py-1 text-sm';

export function FileConverter() {
  const [text, setText] = useState('');
  const [read, setRead] = useState<Read | null>(null);
  const [written, setWritten] = useState<Written[]>([]);
  const asked = useRef(0);

  // [!mark open:12]
  async function open(next: string) {
    setText(next);
    const mine = ++asked.current; // [!note Only the last text opened is shown, if two readings overlap.]
    const result = await readDiagram(next);
    const files = result.ok ? await writeDiagram(result.doc) : [];
    if (mine !== asked.current) return;
    setRead(result);
    setWritten(files);
  }

  return (
    <div className='flex flex-col gap-3'>
      {/* [!mark pick:9] [!note A file people pick is read as text in the browser. Nothing is uploaded.] */}
      <label className='flex flex-col gap-1 text-sm'>
        Open a .mmd, .puml or .drawio file
        <input
          type='file'
          accept='.mmd,.mermaid,.puml,.plantuml,.drawio,.xml,.txt'
          onChange={event => event.target.files?.[0]?.text().then(open)}
        />
      </label>
      <div className='flex flex-wrap items-center gap-2'>
        <span className='text-sm'>Or try a sample:</span>
        {SAMPLES.map(sample => (
          <button
            key={sample.name}
            type='button'
            className={BUTTON}
            onClick={() => open(sample.text)}
          >
            {sample.name}
          </button>
        ))}
      </div>
      <label className='flex flex-col gap-1 text-sm'>
        Or paste Mermaid, PlantUML or the text of a draw.io file
        <textarea
          value={text}
          onChange={event => setText(event.target.value)}
          rows={6}
          spellCheck={false}
          className='rounded-md border border-neutral-400 p-2 font-mono text-xs'
        />
      </label>
      <div>
        <button type='button' className={BUTTON} onClick={() => open(text)}>
          Open
        </button>
      </div>
      <p role='status' className='text-sm'>
        {read ? (read.ok ? `Opened as ${read.from}.` : read.problem) : ''}
      </p>
      {/* [!mark show:16] */}
      {read?.ok ? (
        <>
          <Diagram
            doc={read.doc}
            title={`The diagram read from ${read.from}`}
          />
          <h3 className='font-semibold'>Read from {read.from}</h3>
          <Warnings list={read.warnings} />
          {written.map(file => (
            <section key={file.format} className='flex flex-col gap-1'>
              <div>
                <button
                  type='button'
                  className={BUTTON}
                  onClick={() => saveFile(file.text, file.type, file.file)}
                >
                  Download as {file.format}
                </button>
              </div>
              <Warnings list={file.lost} />
              <details>
                {/* [!note The text the download holds, to read before saving it.] */}
                <summary className='text-sm'>Show the text</summary>
                <pre className='whitespace-pre-wrap break-all rounded-md border border-neutral-300 p-2 text-xs'>
                  {file.text}
                </pre>
              </details>
            </section>
          ))}
        </>
      ) : null}
    </div>
  );
}
