'use client';

import { useEffect, useRef, useState } from 'react';

/** The look the wall opens in, by the page's mode: its warm paper on a
 *  light page and its navy on a dark one. The reader's own choice in the
 *  frame is kept from then on. */
const LOOK_BY_MODE = { light: 'paper', dark: 'night' } as const;

/** Settles once the frame's page has drawn its diagrams, so the pictures
 *  give way to a finished page and never to one half drawn: a drawing
 *  is there and none is still loading. It gives up waiting after five
 *  seconds and shows the page as it is. */
function whenDrawn(frame: HTMLIFrameElement): Promise<void> {
  const started = performance.now();
  return new Promise(resolve => {
    const look = () => {
      let doc: Document | null = null;
      try {
        doc = frame.contentDocument;
      } catch {
        resolve();
        return;
      }
      const drawn =
        !!doc?.querySelector('svg') &&
        !doc.querySelector('[data-drawsmith-status="loading"]');
      if (drawn || performance.now() - started > 5000) resolve();
      else setTimeout(look, 100);
    };
    look();
  });
}

/**
 * Keeps a frame from taking the page's swipes and wheel until the reader
 * has engaged it, as the editor's press to pan does: while it is held a
 * cover lies over the frame, so a swipe or a wheel over it scrolls the
 * page round it. A tap or a click on it, or
 * the keys reaching inside it, engages it: from then on it is used and
 * scrolled as a page is. A press anywhere else on the page holds it
 * again. Gives a function that stops it.
 */
function holdScroll(
  box: HTMLElement,
  frame: HTMLIFrameElement,
  onHeld: (held: boolean) => void
): () => void {
  let doc: Document | null = null;
  try {
    doc = frame.contentDocument;
  } catch {
    doc = null;
  }
  const engage = () => onHeld(false);
  const elsewhere = (event: PointerEvent) => {
    if (!box.contains(event.target as Node)) onHeld(true);
  };
  // A click, not a press: a swipe starts with a press and must scroll
  // the page.
  box.addEventListener('click', engage);
  document.addEventListener('pointerdown', elsewhere, true);
  doc?.addEventListener('focusin', engage, true);
  onHeld(true);
  return () => {
    box.removeEventListener('click', engage);
    document.removeEventListener('pointerdown', elsewhere, true);
    doc?.removeEventListener('focusin', engage, true);
  };
}

/** The frame's two pairs of pictures: the card's, and the frame as it
 *  first shows at a phone's width, which stands in while the frame is as
 *  narrow as the app's own compact view (see examples.css). Only the
 *  pair and the mode shown are loaded, since a hidden lazy picture never
 *  is. */
const SIZES = [
  { size: 'wide', suffix: '', width: 720, height: 450 },
  { size: 'phone', suffix: '-phone', width: 712, height: 1580 },
] as const;

/**
 * A whole app of the gallery, live in a frame. Until it loads, the card's
 * pictures of it (or at a phone's width, its own phone pictures) stand in
 * its place, so the page shows the app at once
 * and the app's own code waits: the frame is given its address only once
 * the page itself has loaded and the frame is near the view, and nothing
 * in it moves until the reader does something. Without scripts the
 * pictures stay, with the link to the app on its own page. A swipe or a
 * wheel over it scrolls the page until the reader presses it
 * (`holdScroll`), and a line at its foot says so while it is held.
 */
export function AppFrame({
  path,
  name,
  title,
  className,
}: {
  /** Its address on the site, including any view parameters. */
  path: string;
  /** The gallery's name for it, which names its pictures. */
  name: string;
  /** What the frame holds, for a screen reader. */
  title: string;
  className?: string;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [src, setSrc] = useState<string | null>(null);
  const [shown, setShown] = useState(false);
  const [held, setHeld] = useState(false);
  const release = useRef<(() => void) | null>(null);
  useEffect(() => () => release.current?.(), []);

  useEffect(() => {
    const element = box.current;
    if (!element) return;
    let near = false;
    let loaded = document.readyState === 'complete';
    const start = () => {
      if (!(near && loaded)) return;
      const dark = document.documentElement.classList.contains('dark');
      const url = new URL(path, location.href);
      url.searchParams.set('look', LOOK_BY_MODE[dark ? 'dark' : 'light']);
      setSrc(url.pathname + url.search);
    };
    const seen = new IntersectionObserver(
      entries => {
        if (entries.some(e => e.isIntersecting)) {
          near = true;
          seen.disconnect();
          start();
        }
      },
      { rootMargin: '400px 0px' }
    );
    seen.observe(element);
    const onLoad = () => {
      loaded = true;
      start();
    };
    if (!loaded) window.addEventListener('load', onLoad, { once: true });
    return () => {
      seen.disconnect();
      window.removeEventListener('load', onLoad);
    };
  }, [path]);

  return (
    <div
      ref={box}
      className={`app-frame${className ? ` ${className}` : ''}`}
      data-app={name}
      data-app-state={shown ? 'live' : src ? 'loading' : 'waiting'}
      data-app-held={shown && held ? '' : undefined}
    >
      <span className='app-frame-picture gallery-picture' aria-hidden='true'>
        {SIZES.map(({ size, suffix, width, height }) => (
          <span key={size} className={`app-frame-${size}`}>
            {(['light', 'dark'] as const).map(mode => (
              // biome-ignore lint/performance/noImgElement: a static export serves pictures as files, with no image service
              <img
                key={mode}
                className={`gallery-shot-${mode}`}
                src={`/gallery/${name}-${mode}${suffix}.webp`}
                alt=''
                width={width}
                height={height}
                loading='lazy'
                decoding='async'
              />
            ))}
          </span>
        ))}
      </span>
      {src ? (
        <iframe
          src={src}
          title={title}
          className={shown ? 'app-frame-live' : undefined}
          onLoad={event => {
            const frame = event.currentTarget;
            release.current?.();
            if (box.current)
              release.current = holdScroll(box.current, frame, setHeld);
            whenDrawn(frame).then(() => setShown(true));
          }}
        />
      ) : null}
      {shown && held ? (
        <div className='app-frame-cover' aria-hidden='true'>
          <p className='app-frame-hint'>
            Tap or click to use it and scroll inside
          </p>
        </div>
      ) : null}
    </div>
  );
}
