import '@drawsmith/core/theme.css';
import '@drawsmith/core/fonts.css';
import './styles.css';
import { fontFaceCss } from '@drawsmith/core/font-set';
import { MONO_FONT_SET } from '@drawsmith/core/font-set/mono';
import { StrictMode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { App } from './app';

// The monospace set the cards' second lines are measured in, as faces the
// page draws them with. The page's own figures use it too.
const faces = document.createElement('style');
faces.textContent = fontFaceCss(MONO_FONT_SET);
document.head.append(faces);

const element = document.getElementById('root');
if (element) {
  // Kept across hot reloads, so an edit does not make a second root.
  const root: Root = import.meta.hot?.data.root ?? createRoot(element);
  if (import.meta.hot) import.meta.hot.data.root = root;
  root.render(
    <StrictMode>
      <App />
    </StrictMode>
  );
}
