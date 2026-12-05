// Samples from the test corpus, read as text at build time.
import json from '../../../corpus/json/flowchart/architecture.json?raw';
import serverless from '../../../corpus/mermaid/architecture/aws-serverless.mmd?raw';
import domain from '../../../corpus/mermaid/class/ecommerce-domain.mmd?raw';
import billing from '../../../corpus/mermaid/er/saas-billing.mmd?raw';
import architecture from '../../../corpus/mermaid/flowchart/architecture.mmd?raw';
import checkout from '../../../corpus/mermaid/flowchart/checkout-flow.mmd?raw';
import pipeline from '../../../corpus/mermaid/flowchart/ci-cd-pipeline.mmd?raw';
import k8s from '../../../corpus/mermaid/flowchart/k8s-cluster.mmd?raw';
import release from '../../../corpus/mermaid/flowchart/mixed-ar-en-release.mmd?raw';
import reply from '../../../corpus/mermaid/messy/model-reply-fenced.mmd?raw';
import launch from '../../../corpus/mermaid/mindmap/product-launch.mmd?raw';
import payment from '../../../corpus/mermaid/sequence/checkout-payment.mmd?raw';
import oauth from '../../../corpus/mermaid/sequence/oauth-pkce.mmd?raw';
import lifecycle from '../../../corpus/mermaid/state/order-lifecycle.mmd?raw';

export interface Sample {
  id: string;
  name: string;
  /** The Mermaid text, or a document written as JSON, or a way to load
   *  it for a sample too large to ship with the page. */
  text: string | (() => Promise<string>);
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
  { id: 'serverless', name: 'Architecture with icons', text: serverless },
  { id: 'pipeline', name: 'CI pipeline', text: pipeline },
  { id: 'payment', name: 'Sequence: payment', text: payment },
  { id: 'oauth', name: 'Sequence: OAuth', text: oauth },
  { id: 'domain', name: 'Class', text: domain },
  { id: 'billing', name: 'ER', text: billing },
  { id: 'lifecycle', name: 'State', text: lifecycle },
  { id: 'launch', name: 'Mind map', text: launch },
  { id: 'reply', name: "A model's reply", text: reply },
  /* A document written as JSON, which streams as Mermaid does: each box
     and line is drawn once it is whole. */
  { id: 'json', name: 'A document as JSON', text: json },
  { id: 'gantt', name: 'Gantt (not yet)', text: GANTT },
  {
    /* 2,000 services in 42 subgraphs with 5,065 calls, from the stress
       corpus. Layout takes a few seconds; once drawn, only what is in view
       is kept in the page. Loaded when chosen. */
    id: 'large',
    name: 'Large: 2,000 services',
    text: () =>
      import('../../../corpus/stress/services-2000.mmd?raw').then(
        m => m.default
      ),
  },
];
