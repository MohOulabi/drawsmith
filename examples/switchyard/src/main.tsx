import '@drawsmith/core/theme.css';
import '@drawsmith/core/fonts.css';
import '@ui-sdk/core/layer.css';
import '@fontsource-variable/geist';
import '@fontsource-variable/geist-mono';
import './style.css';
import {
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './app';
import type { Operation } from './history';

// Deep-link the lesson. A pasted repository never enters the URL.
const ROOT = createRootRoute();
const LESSON = createRoute({
  getParentRoute: () => ROOT,
  path: '/',
  validateSearch: (search: Record<string, unknown>): { op?: Operation } => {
    const op = search.op;
    return op === 'merge' || op === 'cherry-pick' || op === 'rebase'
      ? { op }
      : {};
  },
  component: Lesson,
});
function Lesson() {
  const { op = 'rebase' } = LESSON.useSearch();
  const navigate = LESSON.useNavigate();
  return (
    <App
      operation={op}
      onOperation={next => void navigate({ search: { op: next } })}
    />
  );
}
const ROUTER = createRouter({
  routeTree: ROOT.addChildren([LESSON]),
  basepath: import.meta.env.BASE_URL,
});
const root = document.getElementById('root');
if (!root) throw new Error('Missing root element');
createRoot(root).render(
  <StrictMode>
    <RouterProvider router={ROUTER} />
  </StrictMode>
);
