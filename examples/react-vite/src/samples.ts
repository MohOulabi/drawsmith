// Samples from the test corpus, read as text at build time.
import architecture from '../../../corpus/mermaid/flowchart/architecture.mmd?raw';
import checkout from '../../../corpus/mermaid/flowchart/checkout-flow.mmd?raw';
import pipeline from '../../../corpus/mermaid/flowchart/ci-cd-pipeline.mmd?raw';
import k8s from '../../../corpus/mermaid/flowchart/k8s-cluster.mmd?raw';
import release from '../../../corpus/mermaid/flowchart/mixed-ar-en-release.mmd?raw';
import reply from '../../../corpus/mermaid/messy/model-reply-fenced.mmd?raw';

export interface Sample {
  id: string;
  name: string;
  text: string;
}

const GANTT = `gantt
  title Launch plan
  dateFormat YYYY-MM-DD
  section Build
  Parser      :a1, 2026-01-05, 10d
  Viewer      :a2, after a1, 12d
  section Ship
  Beta        :b1, after a2, 7d
`;

export const SAMPLES: Sample[] = [
  { id: 'architecture', name: 'Architecture', text: architecture },
  { id: 'checkout', name: 'Checkout flow', text: checkout },
  { id: 'k8s', name: 'Nested subgraphs', text: k8s },
  { id: 'release', name: 'Arabic and English', text: release },
  { id: 'pipeline', name: 'CI pipeline', text: pipeline },
  { id: 'reply', name: "A model's reply", text: reply },
  { id: 'gantt', name: 'Gantt (not yet)', text: GANTT },
];
