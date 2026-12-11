// The engine's bundled faces, which an exported picture embeds for what
// the engine measured its labels with.
import '@drawsmith/core/fonts.css';
import './editor.css';
import { fontFaceCss } from '@drawsmith/core/font-set';
import { StrictMode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { WALL_FONTS } from '../wall/fonts';
import { EditorPage } from './page';

// The monospace face the boxes are measured in: a page places its rules
// itself.
const faces = document.createElement('style');
faces.textContent = fontFaceCss(WALL_FONTS);
document.head.append(faces);

const element = document.getElementById('root');
if (!element) throw new Error('no #root element');
// Kept across hot updates, so a rebuilt module renders into the same root.
const root: Root = import.meta.hot?.data.root ?? createRoot(element);
if (import.meta.hot) import.meta.hot.data.root = root;
root.render(
  <StrictMode>
    <EditorPage />
  </StrictMode>
);
