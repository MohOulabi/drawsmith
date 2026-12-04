'use client';

import { Diagram, type DiagramHandle } from '@drawsmith/react';
import { useEffect, useRef, useState } from 'react';
import { RECORDED } from './recorded-reply';

const SPEEDS = { slow: 3, normal: 1, fast: 0.25 } as const;

// Plays the recorded reply back piece by piece, as the model sent it, at
// the speed chosen. `text` is what has arrived so far, and `done` turns
// true with the last piece: that is what `streaming` is told.
function usePlayback(speed: keyof typeof SPEEDS, run: number) {
  const [text, setText] = useState('');
  const [done, setDone] = useState(false);
  useEffect(() => {
    setText('');
    setDone(false);
    if (run === 0) return;
    let index = 0;
    let timer: ReturnType<typeof setTimeout>;
    const next = () => {
      const piece = RECORDED[index++];
      if (!piece) {
        setDone(true);
        return;
      }
      timer = setTimeout(() => {
        setText(sofar => sofar + piece.text);
        next();
      }, piece.wait * SPEEDS[speed]);
    };
    next();
    return () => clearTimeout(timer);
  }, [speed, run]);
  return { text, done };
}

export function StreamReplay() {
  const [speed, setSpeed] = useState<keyof typeof SPEEDS>('normal');
  const [settle, setSettle] = useState<'fresh' | 'keep'>('fresh');
  const [run, setRun] = useState(1);
  const { text, done } = usePlayback(speed, run);
  const diagram = useRef<DiagramHandle>(null);

  return (
    <div>
      <div className='mb-2 flex flex-wrap gap-2'>
        <button type='button' onClick={() => setRun(r => r + 1)}>
          Play again
        </button>
        <label>
          Speed{' '}
          <select
            value={speed}
            onChange={e => setSpeed(e.target.value as keyof typeof SPEEDS)}
          >
            <option value='slow'>Slow</option>
            <option value='normal'>As recorded</option>
            <option value='fast'>Fast</option>
          </select>
        </label>
        <label>
          When it ends{' '}
          <select
            value={settle}
            onChange={e => setSettle(e.target.value as 'fresh' | 'keep')}
          >
            <option value='fresh'>Lay out afresh</option>
            <option value='keep'>Keep what grew</option>
          </select>
        </label>
        <button type='button' onClick={() => diagram.current?.relayout()}>
          Lay out afresh now
        </button>
      </div>
      <Diagram
        ref={diagram}
        source={text}
        streaming={!done}
        settle={settle}
        title='A pull request, as the reply arrives'
        style={{ height: 460 }}
      />
      <p className='example-note'>
        {done ? 'The reply is complete.' : `${text.length} characters so far.`}
      </p>
    </div>
  );
}
