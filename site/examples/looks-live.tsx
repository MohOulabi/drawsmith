'use client';

/* The looks as the site runs them: the App with the stylesheets and font
   faces a reader's src/main.tsx loads, and under it the code of the look
   chosen, highlighted when the page was built. */
import './looks/src/looks.css';
import './looks/src/looks/blueprint.css';
import './looks/src/looks/editorial.css';
import './looks/src/looks/soft.css';
import './looks/src/looks/brutalist.css';
import './looks/src/looks/transit.css';
import './looks/src/looks/terminal.css';
import { fontFaceCss } from '@drawsmith/core/font-set';
import { MONO_FONT_SET } from '@drawsmith/core/font-set/mono';
import { type ReactNode, useState } from 'react';
import App from './looks/src/App';
import { SERIF_FONTS } from './looks/src/fonts/serif';
import { LOOKS } from './looks/src/looks';

const FACES = fontFaceCss(MONO_FONT_SET) + fontFaceCss(SERIF_FONTS);

/** The App, and the files of the chosen look below it: `code` holds each
 *  look's blocks by its id. */
export function LooksLive({ code }: { code?: Record<string, ReactNode> }) {
  const [look, setLook] = useState(LOOKS[0]?.id ?? '');
  return (
    <>
      <style>{FACES}</style>
      <App look={look} onLook={setLook} />
      {code?.[look] ? (
        <div key={look} className='looks-code' data-look-code={look}>
          {code[look]}
        </div>
      ) : null}
    </>
  );
}
