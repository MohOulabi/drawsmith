import '@drawsmith/core/theme.css';
import '@drawsmith/core/fonts.css';
import { fontFaceCss } from '@drawsmith/core/font-set'; // [!code ++]
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App';
import { brandFonts } from './brand-fonts'; // [!code ++]

// [!mark faces:3] [!code ++] [!note One @font-face rule for each face, in the page before the first diagram draws.]
const faces = document.createElement('style');
faces.textContent = fontFaceCss(brandFonts);
document.head.append(faces);

const root = document.getElementById('root');
if (root) {
  createRoot(root).render(
    <StrictMode>
      <App />
    </StrictMode>
  );
}
