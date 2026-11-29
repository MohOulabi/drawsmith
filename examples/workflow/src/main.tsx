// The engine's own faces, which an exported picture embeds for what the
// engine measured its labels with.
import '@drawsmith/core/fonts.css';
import '@fontsource-variable/fustat';
import '@fontsource/cascadia-mono/400.css';
// A line a run is passing along moves; the rest of a run's look is the
// theme's marks.
import '@drawsmith/workflow/run.css';
import './workflow.css';
import { StrictMode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { WorkflowPage } from './page';

const element = document.getElementById('root');
if (!element) throw new Error('no #root element');
// Kept across hot updates, so a rebuilt module renders into the same root.
const root: Root = import.meta.hot?.data.root ?? createRoot(element);
if (import.meta.hot) import.meta.hot.data.root = root;
root.render(
  <StrictMode>
    <WorkflowPage />
  </StrictMode>
);
