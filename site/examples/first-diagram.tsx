'use client';

import { Diagram } from '@drawsmith/react';

const source = `flowchart LR
  visit([Visitor opens the page]) --> signed{Signed in?}
  signed -->|Yes| home[Show the dashboard]
  signed -->|No| form[Show the sign-in form]
  form --> home`;

export function FirstDiagram() {
  return <Diagram source={source} title='Signing in' />;
}
