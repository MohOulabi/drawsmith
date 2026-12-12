import '@drawsmith/core/theme.css';
import '@drawsmith/core/fonts.css';
import { fontFaceCss } from '@drawsmith/core/font-set';
import { MONO_FONT_SET } from '@drawsmith/core/font-set/mono';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
// [!mark styles:7] [!note Every stylesheet is loaded here. Each look's own is scoped to data-look on the app's root.]
import './looks.css';
import './looks/blueprint.css';
import './looks/editorial.css';
import './looks/soft.css';
import './looks/brutalist.css';
import './looks/transit.css';
import './looks/terminal.css';
import App from './App';
import { SERIF_FONTS } from './fonts/serif';

// [!mark faces:3] [!note The faces of both font sets, so the page draws the fonts the labels were measured in.]
const faces = document.createElement('style');
faces.textContent = fontFaceCss(MONO_FONT_SET) + fontFaceCss(SERIF_FONTS);
document.head.append(faces);

const root = document.getElementById('root');
if (root) {
  createRoot(root).render(
    <StrictMode>
      <App />
    </StrictMode>
  );
}
