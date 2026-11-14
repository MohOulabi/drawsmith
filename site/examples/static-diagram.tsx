import { StaticDiagram } from '@drawsmith/react/server';

const source = `stateDiagram-v2
  [*] --> Draft
  Draft --> Review: Ask for review
  Review --> Draft: Changes asked
  Review --> Published: Approve
  Published --> [*]`;

// Markup and nothing else: no script runs for it, in the page or after.
export function NoScript() {
  return (
    <StaticDiagram source={source} title='A page from draft to published' />
  );
}
