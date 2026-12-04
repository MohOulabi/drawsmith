// [!mark styles:2]
import '@drawsmith/core/theme.css';
import '@drawsmith/core/fonts.css'; // [!note Each box is sized for this font, so without it the words sit wrong.]
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App';

const root = document.getElementById('root');
if (root) {
  createRoot(root).render(
    <StrictMode>
      <App />
    </StrictMode>
  );
}
