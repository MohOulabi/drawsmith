import '@drawsmith/core/theme.css';
import '@drawsmith/core/fonts.css';
import '@ui-sdk/core/layer.css';
import '@fontsource-variable/geist';
import '@fontsource-variable/geist-mono';
import './style.css';
import './panel.css';
import './responsive.css';
import './interactions.css';
import './feedback.css';
import {
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './app';
import { OPERATIONS, type Operation } from './history';
import { SCENARIO_IDS, SCENARIOS, type ScenarioId } from './scenarios';

// Deep-link the lesson. A pasted repository never enters the URL.
const ROOT = createRootRoute();
const LESSON = createRoute({
  getParentRoute: () => ROOT,
  path: '/',
  validateSearch: (
    search: Record<string, unknown>
  ): { op?: Operation; scenario?: ScenarioId } => ({
    op: OPERATIONS.find(op => op === search.op),
    scenario: SCENARIO_IDS.find(id => id === search.scenario),
  }),
  component: Lesson,
});
function Lesson() {
  const search: { scenario?: ScenarioId; op?: Operation } = LESSON.useSearch();
  const scenario = search.scenario ?? 'storefront';
  const op = search.op ?? SCENARIOS[scenario].operation;
  const navigate = LESSON.useNavigate();
  return (
    <App
      key={scenario}
      scenario={scenario}
      operation={op}
      onScenario={next => void navigate({ search: { scenario: next } })}
      onOperation={next => void navigate({ search: { scenario, op: next } })}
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
