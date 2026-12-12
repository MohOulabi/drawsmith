import '@drawsmith/core/theme.css';
import '@drawsmith/core/fonts.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
// [!mark motion] [!note Moves a flowing line, and holds it still for readers who ask for less motion.]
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
