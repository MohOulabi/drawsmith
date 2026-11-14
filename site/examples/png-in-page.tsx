'use client';

import { renderSvg } from '@drawsmith/core/svg';
import { renderPng } from '@drawsmith/export/browser';
import { Diagram, useDiagramScene } from '@drawsmith/react';
import { useEffect, useState } from 'react';

const source = `flowchart LR
  draft[Draft] --> review{Review}
  review -->|Approve| publish([Publish])
  review -->|Change| draft`;

// The scene the page draws, written as an SVG string and drawn by the
// browser into a PNG at twice its size, in dark colours.
export function PngInPage() {
  const state = useDiagramScene({ source });
  const [url, setUrl] = useState<string | null>(null);
  const make = async () => {
    if (state.status !== 'ok') return;
    const blob = await renderPng(renderSvg(state.scene), {
      scale: 2,
      colors: 'dark',
    });
    setUrl(URL.createObjectURL(blob));
  };
  useEffect(
    () => () => {
      if (url) URL.revokeObjectURL(url);
    },
    [url]
  );
  return (
    <div>
      <Diagram source={source} title='A review' />
      <div className='example-controls'>
        <button type='button' onClick={make} disabled={state.status !== 'ok'}>
          Make a PNG
        </button>
        {url ? (
          <a href={url} download='review.png' className='button-link'>
            Save review.png
          </a>
        ) : null}
      </div>
      {url ? (
        // biome-ignore lint/performance/noImgElement: a picture the page made itself, at a blob address
        <img
          src={url}
          alt='The review flow, as a PNG'
          className='example-png'
        />
      ) : null}
    </div>
  );
}
