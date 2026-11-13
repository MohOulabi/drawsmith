import '@drawsmith/core/theme.css';
import '@drawsmith/core/fonts.css';
import './styles.css';

import { StrictMode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { App } from './app';
import { SAMPLES } from './samples';

/* `?sample=<id>` opens the page on that sample, its text loaded before the
   first render, so even the large one is the diagram's first drawing. */
const wanted = SAMPLES.find(
  s => s.id === new URLSearchParams(location.search).get('sample')
);
const start = wanted
  ? {
      id: wanted.id,
      text: typeof wanted.text === 'string' ? wanted.text : await wanted.text(),
    }
  : undefined;

// One root for the page's life: a hot reload in the dev server renders
// into the root it made before rather than making a second one.
const container = document.getElementById('root');
if (container) {
  const root: Root =
    (import.meta.hot?.data.root as Root | undefined) ?? createRoot(container);
  if (import.meta.hot) import.meta.hot.data.root = root;
  root.render(
    <StrictMode>
      <App start={start} />
    </StrictMode>
  );
}
