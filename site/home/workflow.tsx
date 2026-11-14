'use client';

// The workflow section: the library is also what a workflow builder is
// built on. The live part loads when the section nears the view, and its
// picture drawn when the site was built stands in until then.

import * as React from 'react';
import { Code, Words } from './code';
import { COPY, type Lang } from './copy';
import { LINKS } from './facts';
import type { CodeLines } from './highlight';
import { Still } from './sections';
import { useNear } from './shared';

const FlowEditor = React.lazy(() => import('./live/flow-editor'));

export function Workflow({
  lang,
  still,
  code,
}: {
  lang: Lang;
  still: string;
  code: CodeLines;
}): React.JSX.Element {
  const t = COPY[lang];
  const ref = React.useRef<HTMLDivElement>(null);
  const near = useNear(ref);
  const stand = (
    <div className='flow-canvas'>
      <Still svg={still} />
    </div>
  );
  return (
    <section className='sec' id='workflows' aria-labelledby='workflows-title'>
      <div className='wrap'>
        <div className='sec-side flow'>
          <div className='sec-say'>
            <h2 id='workflows-title' className='title'>
              {t.flow.title}
            </h2>
            <p className='body'>
              <Words text={t.flow.body} />
            </p>
            <Code lines={code} className='flow-code' />
            <a className='act' href={LINKS.workflow}>
              {t.flow.see}
            </a>
          </div>
          <div className='sec-show flow-show' ref={ref}>
            {near ? (
              <React.Suspense fallback={stand}>
                <FlowEditor lang={lang} />
              </React.Suspense>
            ) : (
              stand
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
