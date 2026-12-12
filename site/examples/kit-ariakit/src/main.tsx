import '@drawsmith/core/theme.css';
import '@drawsmith/core/fonts.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import './editor/editor.css'; // [!mark styles] [!note The editor's look, scoped under the kit-ariakit class. Every stylesheet is loaded here.]
import App from './App';

const root = document.getElementById('root');
if (root) {
  createRoot(root).render(
    <StrictMode>
      <App />
    </StrictMode>
  );
}
