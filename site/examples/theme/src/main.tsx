import '@drawsmith/core/theme.css';
import '@drawsmith/core/fonts.css';
import './brand.css'; // [!mark brand] [!code ++] [!note After theme.css, so your colours win over the defaults.]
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
