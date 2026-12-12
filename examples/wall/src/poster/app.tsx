import type { PaletteKey } from '@drawsmith/core';
import { type Theme, themeSwatches } from '@drawsmith/core/theme';
import { Diagram } from '@drawsmith/react';
import * as React from 'react';
import { CARDS, type Card, type Lang } from '../wall/cards';
import { cardDoc } from '../wall/documents';
import { WALL_FONTS } from '../wall/fonts';
import { isDark, LOOKS, type LookId, lookOf } from '../wall/looks';
import { POSTER } from './words';

/** What the address asks for: `?look=` and `?lang=`. */
function fromAddress(): { look: LookId; lang: Lang } {
  const q = new URLSearchParams(location.search);
  return {
    look: lookOf(q.get('look')).id,
    lang: q.get('lang') === 'ar' ? 'ar' : 'en',
  };
}

/** The page's own colours, read from the theme it shows, so a look is
 *  one theme object and nothing more. Words in a palette colour take the
 *  colour's text form from `themeSwatches`, which reads on the ground. */
function chromeOf(theme: Theme): React.CSSProperties {
  const c = theme.dark;
  const swatch = (key: PaletteKey) =>
    themeSwatches(theme).find(s => s.key === key)?.dark ?? {
      color: c.ink,
      ink: c.ink,
      on: c.background,
    };
  return {
    '--ground': c.background,
    '--ink': c.ink,
    '--muted': c.muted,
    '--line': swatch('slate').color,
    '--accent': swatch('emerald').ink,
    '--quiet': swatch('sky').ink,
    '--shade': isDark(theme) ? '#000' : swatch('slate').color,
    colorScheme: isDark(theme) ? 'dark' : 'light',
  } as React.CSSProperties;
}

/** The documents of every card in one language, made once per language. */
const DOCS = {
  en: CARDS.map(card => cardDoc(card, 'en')),
  ar: CARDS.map(card => cardDoc(card, 'ar')),
};

function editorLink(index: number | null, look: LookId, lang: Lang): string {
  const q = new URLSearchParams();
  if (index !== null) q.set('card', String(index + 1));
  if (look !== LOOKS[0].id) q.set('look', look);
  if (lang === 'ar') q.set('lang', 'ar');
  const query = q.toString();
  return `editor/${query ? `?${query}` : ''}`;
}

function CardPanel({
  card,
  index,
  theme,
  look,
  lang,
}: {
  card: Card;
  index: number;
  theme: Theme;
  look: LookId;
  lang: Lang;
}): React.JSX.Element {
  const number = String(index + 1).padStart(2, '0');
  return (
    <article className='card' data-card={card.id}>
      <header className='card-head'>
        <h3>
          <span className='card-number'>{number}</span>
          {card.title[lang]}
        </h3>
        <a className='card-open' href={editorLink(index, look, lang)}>
          {POSTER.open[lang]}
          <span className='sr-only'>: {card.title[lang]}</span>
        </a>
      </header>
      <div className='card-diagram'>
        <Diagram
          doc={DOCS[lang][index]}
          theme={theme}
          fontSet={WALL_FONTS}
          interactive={false}
          title={card.title[lang]}
        />
      </div>
      <p className='card-caption'>{card.caption[lang]}</p>
    </article>
  );
}

/** A window this narrow takes the compact header. */
const NARROW = '(max-width: 720px)';

/** Whether the page takes its compact header: on a narrow window, or
 *  inside another page's frame, where the first thing seen should be a
 *  diagram and not the heading. */
function useCompact(): boolean {
  const framed = typeof window !== 'undefined' && window.self !== window.top;
  const [narrow, setNarrow] = React.useState(
    () => typeof window !== 'undefined' && matchMedia(NARROW).matches
  );
  React.useEffect(() => {
    const query = matchMedia(NARROW);
    const update = () => setNarrow(query.matches);
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);
  return framed || narrow;
}

export function Poster(): React.JSX.Element {
  const [{ look, lang }, setChoice] = React.useState(fromAddress);
  const compact = useCompact();
  const chosen = lookOf(look);
  const theme = chosen.theme;

  // The address keeps the choice, so a reload or a shared link shows it.
  React.useEffect(() => {
    const q = new URLSearchParams(location.search);
    if (look === LOOKS[0].id) q.delete('look');
    else q.set('look', look);
    if (lang === 'ar') q.set('lang', 'ar');
    else q.delete('lang');
    const query = q.toString();
    history.replaceState(
      null,
      '',
      `${location.pathname}${query ? `?${query}` : ''}`
    );
    const root = document.documentElement;
    root.lang = lang;
    root.dir = lang === 'ar' ? 'rtl' : 'ltr';
    document.title = `${POSTER.headingFirst[lang]} ${POSTER.headingSecond[lang]}`;
  }, [look, lang]);

  const language = (
    <button
      type='button'
      className='language'
      lang={lang === 'ar' ? 'en' : 'ar'}
      onClick={() =>
        setChoice(c => ({ ...c, lang: c.lang === 'ar' ? 'en' : 'ar' }))
      }
    >
      {POSTER.otherLanguage[lang]}
    </button>
  );
  const lead = <p className='lead'>{POSTER.lead[lang]}</p>;
  const cards = CARDS.map((card, index) => (
    <CardPanel
      key={card.id}
      card={card}
      index={index}
      theme={theme}
      look={look}
      lang={lang}
    />
  ));

  return (
    <div
      className='poster'
      style={chromeOf(theme)}
      data-look={look}
      data-compact={compact ? '' : undefined}
    >
      <header className='masthead'>
        <h1>
          <span>{POSTER.headingFirst[lang]}</span>{' '}
          <span className='accent'>{POSTER.headingSecond[lang]}</span>
        </h1>
        {compact ? (
          // One row: the look as a list to pick from, the language and the
          // editor. The lead waits below the first card.
          <div className='controls'>
            <label className='look-pick'>
              <span>{POSTER.look[lang]}</span>
              <select
                value={look}
                onChange={event => {
                  // Read now: the element is gone from the event by the
                  // time the state is worked out.
                  const picked = lookOf(event.currentTarget.value).id;
                  setChoice(c => ({ ...c, look: picked }));
                }}
              >
                {LOOKS.map(l => (
                  <option key={l.id} value={l.id}>
                    {l.name[lang]}
                  </option>
                ))}
              </select>
            </label>
            {language}
            <a
              className='whole'
              href={editorLink(null, look, lang)}
              aria-label={POSTER.wholeWall[lang]}
            >
              {POSTER.editor[lang]}
            </a>
          </div>
        ) : (
          <>
            {lead}
            <div className='controls'>
              <fieldset className='switch'>
                <legend>{POSTER.look[lang]}</legend>
                {LOOKS.map(l => (
                  <label key={l.id} data-on={l.id === look ? '' : undefined}>
                    <input
                      type='radio'
                      name='look'
                      value={l.id}
                      checked={l.id === look}
                      onChange={() => setChoice(c => ({ ...c, look: l.id }))}
                    />
                    {l.name[lang]}
                  </label>
                ))}
              </fieldset>
              {language}
              <a className='whole' href={editorLink(null, look, lang)}>
                {POSTER.wholeWall[lang]}
              </a>
            </div>
          </>
        )}
      </header>
      <main>
        <h2 className='sr-only'>{POSTER.cards[lang]}</h2>
        <div className='grid'>
          {compact ? (
            <>
              {cards[0]}
              <div className='grid-lead'>{lead}</div>
              {cards.slice(1)}
            </>
          ) : (
            cards
          )}
        </div>
      </main>
      <footer className='footer'>{POSTER.made[lang]}</footer>
    </div>
  );
}
