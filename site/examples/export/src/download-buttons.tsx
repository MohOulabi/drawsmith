'use client'; // [!note Next.js and other server component setups need this line. Vite ignores it.]

import { renderSvg } from '@drawsmith/core/svg';
import { renderPng } from '@drawsmith/export/browser';
import { useEditorSession } from '@drawsmith/react/edit';
import { useState } from 'react';

// [!mark save-file:8]
function saveFile(file: Blob, name: string) {
  const url = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000); // [!note Frees the file once the browser has started the download.]
}

export function DownloadButtons() {
  const session = useEditorSession();
  const [problem, setProblem] = useState('');

  // [!mark svg:4] [!note The picture on the canvas now, with every change people made.]
  function pictureAsSvg() {
    const scene = session?.getScene();
    return scene ? renderSvg(scene) : null;
  }

  // [!mark svg-file:5]
  function downloadSvg() {
    const svg = pictureAsSvg();
    if (svg)
      saveFile(new Blob([svg], { type: 'image/svg+xml' }), 'order-flow.svg');
  }

  async function downloadPng() {
    const svg = pictureAsSvg();
    if (!svg) return;
    // [!mark png:7]
    try {
      const png = await renderPng(svg, { scale: 2 }); // [!note Twice the size on screen, so it stays sharp on a sharp screen.]
      saveFile(png, 'order-flow.png');
      setProblem('');
    } catch {
      setProblem('The PNG could not be made.');
    }
  }

  return (
    <>
      <button type='button' onClick={downloadSvg} disabled={!session}>
        SVG
      </button>
      <button type='button' onClick={downloadPng} disabled={!session}>
        PNG
      </button>
      {problem ? <span>{problem}</span> : null}
    </>
  );
}
