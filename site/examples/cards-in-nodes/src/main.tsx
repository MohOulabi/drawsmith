import '@drawsmith/core/theme.css';
import '@drawsmith/core/fonts.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import './service-map.css'; // [!mark styles] [!note Loaded here with the other stylesheets, so App and its files hold none.]
import App from './App';

const root = document.getElementById('root');
if (root) {
  createRoot(root).render(
    <StrictMode>
      <App />
    </StrictMode>
  );
}
