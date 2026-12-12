// How each step behaves in a test run, kept by the page per workflow and
// read by the cards, the side panel and the runs.

import type { Id } from '@drawsmith/core';
import * as React from 'react';
import type { TestOutcome } from '../flow/handlers';

export interface OutcomesValue {
  of(step: Id): TestOutcome;
  set(step: Id, outcome: TestOutcome): void;
}

const Outcomes = React.createContext<OutcomesValue>({
  of: () => 'succeeds',
  set: () => {},
});

export const OutcomesProvider = Outcomes.Provider;

export function useOutcomes(): OutcomesValue {
  return React.useContext(Outcomes);
}
