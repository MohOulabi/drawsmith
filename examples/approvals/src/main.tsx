// The engine's own faces, and the page's.
import '@drawsmith/core/fonts.css';
import '@fontsource-variable/fustat';
// A line a run is passing along moves; the rest of a run's look is the
// theme's marks.
import '@drawsmith/workflow/run.css';
import './approvals.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { ApprovalsPage } from './page';

const element = document.getElementById('root');
if (!element) throw new Error('no #root element');
createRoot(element).render(
  <StrictMode>
    <ApprovalsPage />
  </StrictMode>
);
