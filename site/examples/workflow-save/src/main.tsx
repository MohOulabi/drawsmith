import '@drawsmith/core/theme.css';
import '@drawsmith/core/fonts.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
// [!note Moves a flowing line, as on Show a run as it happens.]
import '@drawsmith/workflow/run.css';
import App from './App';

const root = document.getElementById('root');
if (root) {
  createRoot(root).render(
    <StrictMode>
      <App />
    </StrictMode>
  );
}
