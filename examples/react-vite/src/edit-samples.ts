// What the editing page can open: the architecture sample, a generated
// diagram of 200 nodes the editor routes while it is dragged, and the
// 2,000-service stress diagram, which it does not.
import architecture from '../../../corpus/mermaid/flowchart/architecture.mmd?raw';
import checkout from '../../../corpus/mermaid/flowchart/checkout-flow.mmd?raw';
import k8s from '../../../corpus/mermaid/flowchart/k8s-cluster.mmd?raw';

export interface EditSample {
  id: string;
  name: string;
  text: string | (() => Promise<string>);
}

/** Two hundred services in ten groups of twenty: each calls the next in
 *  its group, every fourth calls one two ahead, and each group's first
 *  calls the next group's, 249 calls in all. */
function services(): string {
  const lines = ['flowchart LR'];
  const edges: string[] = [];
  for (let g = 0; g < 10; g++) {
    lines.push(`  subgraph area${g}[Area ${g + 1}]`);
    for (let i = 0; i < 20; i++)
      lines.push(`    s${g}_${i}[Service ${g * 20 + i + 1}]`);
    lines.push('  end');
    for (let i = 1; i < 20; i++) edges.push(`  s${g}_${i - 1} --> s${g}_${i}`);
    for (let i = 0; i + 2 < 20; i += 4)
      edges.push(`  s${g}_${i} --> s${g}_${i + 2}`);
    if (g < 9) edges.push(`  s${g}_0 --> s${g + 1}_0`);
  }
  return [...lines, ...edges].join('\n');
}

export const EDIT_SAMPLES: EditSample[] = [
  { id: 'architecture', name: 'Architecture', text: architecture },
  { id: 'checkout', name: 'Checkout flow', text: checkout },
  { id: 'k8s', name: 'Nested groups', text: k8s },
  { id: 'services-200', name: '200 services', text: services() },
  {
    id: 'large',
    name: '2,000 services',
    text: () =>
      import('../../../corpus/stress/services-2000.mmd?raw').then(
        m => m.default
      ),
  },
];
