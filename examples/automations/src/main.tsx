// The engine's stylesheet and faces, the motion of a line a run passes
// along, then the app's own look.
import '@drawsmith/core/theme.css';
import '@drawsmith/core/fonts.css';
import '@drawsmith/workflow/run.css';
import './styles/app.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './ui/app';

const root = document.getElementById('root');
if (!root) throw new Error('no #root element');
createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>
);
