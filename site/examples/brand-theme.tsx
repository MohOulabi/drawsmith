'use client';

import { createTheme } from '@drawsmith/core/svg';
import { Diagram } from '@drawsmith/react';

// A theme of a brand's own: every field it gives replaces the default's,
// at any depth. Its sizes change layout as well as the look, so it is
// made once, outside the component.
const brand = createTheme({
  light: { palette: { indigo: '#4f3bd1' } },
  dark: { palette: { indigo: '#a99bf5' } },
  node: {
    color: 'indigo',
    strokeWidth: 2,
    fontWeight: 600,
    radii: { rect: 2, round: 14 },
  },
  edge: { strokeWidth: 1.8 },
});

const source = `flowchart LR
  sign([Sign up]) --> verify[Verify the email]
  verify --> plan{Choose a plan}
  plan -->|Free| start[Start the trial]
  plan -->|Paid| pay[Take payment]`;

export function BrandTheme() {
  return <Diagram source={source} theme={brand} title='Signing up' />;
}
