import '@fontsource-variable/fustat';
import '@fontsource/cascadia-mono/400.css';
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
