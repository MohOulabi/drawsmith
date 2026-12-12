import '@drawsmith/core/theme.css';
import '@drawsmith/core/fonts.css';
import { fontFaceCss } from '@drawsmith/core/font-set'; // [!code ++]
import { MONO_FONT_SET } from '@drawsmith/core/font-set/mono'; // [!code ++]
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App';

// [!mark faces:3] [!code ++] [!note One @font-face rule for each weight of the set, so the page draws the font the labels were measured in.]
const faces = document.createElement('style');
faces.textContent = fontFaceCss(MONO_FONT_SET);
document.head.append(faces);

const root = document.getElementById('root');
if (root) {
  createRoot(root).render(
    <StrictMode>
      <App />
    </StrictMode>
  );
}
