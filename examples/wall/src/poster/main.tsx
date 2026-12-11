// The engine's colours and its bundled faces: the poster's own words are
// set in the bundled family too.
import '@drawsmith/core/theme.css';
import '@drawsmith/core/fonts.css';
import './poster.css';
import { fontFaceCss } from '@drawsmith/core/font-set';
import { StrictMode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { WALL_FONTS } from '../wall/fonts';
import { Poster } from './app';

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
    <Poster />
  </StrictMode>
);
