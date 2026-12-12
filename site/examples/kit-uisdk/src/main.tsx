import '@drawsmith/core/theme.css';
import '@drawsmith/core/fonts.css';
import '@ui-sdk/core/layer.css'; // [!mark layer] [!note The little CSS UI SDK's own parts need, such as keeping a closed popup hidden.]
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import './editor/editor.css'; // [!mark styles] [!note The editor's look, scoped under the kit-uisdk class. Every stylesheet is loaded here.]
import App from './App';

const root = document.getElementById('root');
if (root) {
  createRoot(root).render(
    <StrictMode>
      <App />
    </StrictMode>
  );
}
