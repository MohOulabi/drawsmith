import '@drawsmith/core/theme.css';
import '@drawsmith/core/fonts.css';
import './styles.css';

import { StrictMode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { App } from './app';

// One root for the page's life: a hot reload in the dev server renders
// into the root it made before rather than making a second one.
const container = document.getElementById('root');
if (container) {
  const root: Root =
    (import.meta.hot?.data.root as Root | undefined) ?? createRoot(container);
  if (import.meta.hot) import.meta.hot.data.root = root;
  root.render(
    <StrictMode>
      <App />
    </StrictMode>
  );
}
