'use client';

import { renderSvg } from '@drawsmith/core/svg';
import { selectionScene } from '@drawsmith/core/svg/selection';
import { flattenSvg } from '@drawsmith/export';
import { renderPng } from '@drawsmith/export/browser';
import { useDoc, useEditorSession, useSelection } from '@drawsmith/react/edit';
import { useState } from 'react';

function saveFile(file: Blob, name: string) {
  const url = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// [!mark grounds:5] [!note A colour, true for the diagram's own ground, or false for none.]
const GROUNDS = {
  drawn: true,
  none: false,
  white: '#ffffff',
} as const;

const FIELD = 'flex items-center gap-1 text-sm';
const BUTTON = 'rounded-md border border-neutral-400 px-3 py-1 text-sm';

export function ExportPanel() {
  const session = useEditorSession();
  const { doc } = useDoc();
  const selection = useSelection();
  const [scale, setScale] = useState(2);
  const [colors, setColors] = useState<'light' | 'dark'>('light');
  const [ground, setGround] = useState<keyof typeof GROUNDS>('drawn');
  const [onlySelected, setOnlySelected] = useState(false);
  const [status, setStatus] = useState('');
  const [made, setMade] = useState<string | null>(null);

  // [!mark picture:12]
  function picture() {
    const scene = session?.getScene(); // [!note The picture on the canvas now, with every change people made.]
    if (!scene) return null;
    if (!onlySelected) return renderSvg(scene);
    const geometry = session?.getGeometry();
    const part = selectionScene(scene, doc, selection.ids, {
      margin: 16,
      ...(geometry ? { geometry } : {}), // [!note With the geometry, a frame's title is placed exactly as on the canvas.]
    });
    return part ? renderSvg(part) : null;
  }

  // [!mark png:16]
  async function downloadPng() {
    const svg = picture();
    if (!svg) return setStatus('Select something first.');
    try {
      const png = await renderPng(svg, {
        scale,
        colors,
        background: GROUNDS[ground],
      });
      saveFile(png, 'order-flow.png');
      if (made) URL.revokeObjectURL(made);
      setMade(URL.createObjectURL(png)); // [!note The PNG is shown under the buttons, so people see what they saved.]
      setStatus(
        `Downloaded order-flow.png, ${Math.round(png.size / 1024)} kB.`
      );
    } catch {
      setStatus('The PNG could not be made. Try a smaller scale.'); // [!note It throws past 40 million pixels, or 16,384 on a side.]
    }
  }

  // [!mark svg:8] [!note The same choices, with every colour worked out, so any program draws it as the PNG looks.]
  function downloadSvg() {
    const svg = picture();
    if (!svg) return setStatus('Select something first.');
    const flat = flattenSvg(svg, { colors, background: GROUNDS[ground] });
    saveFile(new Blob([flat], { type: 'image/svg+xml' }), 'order-flow.svg');
    setStatus('Downloaded order-flow.svg.');
  }

  return (
    <div className='flex flex-col gap-2 border-t border-neutral-300 pt-2'>
      <div className='flex flex-wrap items-center gap-3'>
        <label className={FIELD}>
          Scale
          <select
            value={scale}
            onChange={event => setScale(Number(event.target.value))}
          >
            <option value={1}>1x</option>
            <option value={2}>2x</option>
            <option value={3}>3x</option>
          </select>
        </label>
        <label className={FIELD}>
          Colours
          <select
            value={colors}
            onChange={event =>
              setColors(event.target.value as 'light' | 'dark')
            }
          >
            <option value='light'>Light</option>
            <option value='dark'>Dark</option>
          </select>
        </label>
        <label className={FIELD}>
          Background
          <select
            value={ground}
            onChange={event =>
              setGround(event.target.value as keyof typeof GROUNDS)
            }
          >
            <option value='drawn'>As drawn</option>
            <option value='none'>None</option>
            <option value='white'>White</option>
          </select>
        </label>
        <label className={FIELD}>
          <input
            type='checkbox'
            checked={onlySelected}
            onChange={event => setOnlySelected(event.target.checked)}
          />
          Only the selection
        </label>
      </div>
      <div className='flex flex-wrap items-center gap-2'>
        <button
          type='button'
          className={BUTTON}
          onClick={downloadPng}
          disabled={!session}
        >
          Download PNG
        </button>
        <button
          type='button'
          className={BUTTON}
          onClick={downloadSvg}
          disabled={!session}
        >
          Download SVG
        </button>
        <span role='status' className='text-sm'>
          {status}
        </span>
      </div>
      {made ? (
        // A checked pattern under the picture shows a see-through ground.
        <img
          src={made}
          alt='The PNG just downloaded'
          className='max-w-full self-start border border-neutral-300'
          style={{
            backgroundImage:
              'conic-gradient(#ddd 25%, #fff 0 50%, #ddd 0 75%, #fff 0)',
            backgroundSize: '16px 16px',
          }}
        />
      ) : null}
    </div>
  );
}
