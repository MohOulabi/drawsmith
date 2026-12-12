import '@drawsmith/core/theme.css';
import '@drawsmith/core/fonts.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
// [!mark import] [!note After index.css, so your values come after the editor's own and win.]
import './brand.css';
import App from './App';

const root = document.getElementById('root');
if (root) {
  createRoot(root).render(
    <StrictMode>
      <App />
    </StrictMode>
  );
}
