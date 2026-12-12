'use client';

/* The UI SDK example as the site runs it: its App with the stylesheets a
   reader's src/main.tsx loads. Every rule in editor.css is scoped to the
   example's root, and UI SDK's own layer touches only its parts. */
import '@ui-sdk/core/layer.css';
import './kit-uisdk/src/editor/editor.css';

export { default as KitUisdkLive } from './kit-uisdk/src/App';
