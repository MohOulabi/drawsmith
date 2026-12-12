import { createFileRoute } from '@tanstack/react-router';
import App from '../App';

// [!mark page] [!note The home page renders App from src/App.tsx, unchanged.]
export const Route = createFileRoute('/')({ component: App });
