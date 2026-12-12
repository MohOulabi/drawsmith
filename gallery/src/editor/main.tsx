// The engine's own faces, which an exported picture embeds for what the
// engine measured its labels with.
import '@drawsmith/core/fonts.css';
import '@fontsource-variable/fustat';
import '@fontsource/cascadia-mono/400.css';
import '../gallery.css';
import { fontFaceCss } from '@drawsmith/core/font-set';
import { StrictMode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { EDITOR_FONTS } from './fonts/set';
import { EditorPage } from './page';

// The page's own fonts, which the editor measures with: a page places
// their rules itself.
const faces = document.createElement('style');
faces.textContent = fontFaceCss(EDITOR_FONTS);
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
