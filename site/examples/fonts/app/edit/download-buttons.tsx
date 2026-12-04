'use client';

import { renderSvg } from '@drawsmith/core/svg';
import { renderPng } from '@drawsmith/export/browser';
import { useEditorSession } from '@drawsmith/react/edit';
import { useState } from 'react';
import { brandFonts } from '../../lib/brand-fonts'; // [!code ++]

function saveFile(file: Blob, name: string) {
  const url = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function DownloadButtons() {
  const session = useEditorSession();
  const [problem, setProblem] = useState('');

  function pictureAsSvg() {
    const scene = session?.getScene();
    // [!mark svg] [!note The editor's theme names your font first, so the SVG does too.]
    return scene ? renderSvg(scene, { theme: session?.theme }) : null;
  }

  function downloadSvg() {
    const svg = pictureAsSvg();
    if (svg)
      saveFile(new Blob([svg], { type: 'image/svg+xml' }), 'order-flow.svg');
  }

  async function downloadPng() {
    const svg = pictureAsSvg();
    if (!svg) return;
    try {
      // [!mark png] [!note Loads each face from its url and puts it inside the picture.]
      const png = await renderPng(svg, { scale: 2, fontSet: brandFonts });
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
