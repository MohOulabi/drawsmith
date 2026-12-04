// [!mark text:6] [!note Every way of drawing below takes this same text.]
export const releaseFlow = `flowchart LR
  push([Push to main]) --> test{Tests pass?}
  test -->|yes| deploy[Deploy]
  test -->|no| fix[Fix and push again]
  fix --> test
  deploy --> live([Live])`;
