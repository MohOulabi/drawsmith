import * as React from 'react';
import { MoonIcon } from '@/components/icons/moon';
import { ScriptsIcon } from '@/components/icons/scripts';
import { SunIcon } from '@/components/icons/sun';
import { DirectionProvider } from '@/components/ui/direction';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { TooltipProvider } from '@/components/ui/tooltip';
import { copyFor, type Lang } from './copy';
import { DiagramSection } from './diagram-section';
import { IconsSection } from './icons-section';
import { Mark } from './mark';
import { OpenSection } from './open-section';
import { PickerSection } from './picker-section';
import { StatesSection } from './states-section';
import { TokensSections } from './tokens-section';
import { TrySection } from './try-section';

type Theme = 'light' | 'dark';

/** Reads the theme and language from the address. */
function fromAddress(): { theme: Theme; lang: Lang } {
  const query = new URLSearchParams(location.search);
  return {
    theme: query.get('theme') === 'dark' ? 'dark' : 'light',
    lang: query.get('lang') === 'ar' ? 'ar' : 'en',
  };
}

/** Writes them back, leaving out what is the default, so the address can be
 *  shared and reloaded. */
function toAddress(theme: Theme, lang: Lang): void {
  const query = new URLSearchParams(location.search);
  if (theme === 'dark') query.set('theme', 'dark');
  else query.delete('theme');
  if (lang === 'ar') query.set('lang', 'ar');
  else query.delete('lang');
  const search = query.toString();
  history.replaceState(
    null,
    '',
    `${location.pathname}${search ? `?${search}` : ''}`
  );
}

export function App(): React.JSX.Element {
  const [{ theme, lang }, setState] = React.useState(fromAddress);
  const t = copyFor(lang);

  React.useLayoutEffect(() => {
    const root = document.documentElement;
    root.setAttribute('data-theme', theme);
    root.lang = lang;
    root.dir = lang === 'ar' ? 'rtl' : 'ltr';
    toAddress(theme, lang);
  }, [theme, lang]);

  return (
    <DirectionProvider dir={lang === 'ar' ? 'rtl' : 'ltr'}>
      <TooltipProvider>
        <header className='sticky top-0 z-40 flex h-[60px] items-center gap-6 border-b-(length:--lw-stroke-line) border-ink bg-ground-raised px-6'>
          <span className='flex items-center gap-2.5 text-lead font-semibold leading-none'>
            <Mark />
            {t.title}
          </span>
          <span className='hidden border-s border-rule ps-4 text-ui text-ink-soft sm:inline'>
            {t.themes}
          </span>
          <span className='flex-1' />
          <ToggleGroup
            type='single'
            aria-label={t.theme}
            value={theme}
            onValueChange={value =>
              value && setState(s => ({ ...s, theme: value as Theme }))
            }
          >
            <ToggleGroupItem value='light'>
              <SunIcon size={16} />
              {t.galley}
            </ToggleGroupItem>
            <ToggleGroupItem value='dark'>
              <MoonIcon size={16} />
              {t.lampblack}
            </ToggleGroupItem>
          </ToggleGroup>
          <ToggleGroup
            type='single'
            aria-label={t.language}
            value={lang}
            onValueChange={value =>
              value && setState(s => ({ ...s, lang: value as Lang }))
            }
          >
            <ToggleGroupItem value='en' lang='en'>
              <ScriptsIcon size={16} />
              English
            </ToggleGroupItem>
            <ToggleGroupItem value='ar' lang='ar'>
              العربية
            </ToggleGroupItem>
          </ToggleGroup>
        </header>
        <main className='mx-auto max-w-[1280px] px-6 pt-12 pb-24'>
          <Intro t={t} />
          <TokensSections t={t} lang={lang} />
          <IconsSection t={t} />
          <StatesSection t={t} lang={lang} />
          <PickerSection t={t} lang={lang} />
          <OpenSection t={t} lang={lang} />
          <TrySection t={t} lang={lang} />
          <DiagramSection t={t} lang={lang} />
        </main>
      </TooltipProvider>
    </DirectionProvider>
  );
}

function Intro({ t }: { t: ReturnType<typeof copyFor> }): React.JSX.Element {
  const facts: [string, string][] = [
    [t.facts.system, 'Lineweight'],
    [t.facts.light, 'Galley'],
    [t.facts.dark, 'Lampblack'],
    [t.facts.type, 'Fustat, Cascadia Mono'],
    [t.facts.builtFrom, t.facts.builtFromValue],
  ];
  return (
    <div className='mb-20 grid gap-8 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] lg:items-end'>
      <div>
        <h1 className='text-h1 font-semibold tracking-[-0.015em]'>{t.title}</h1>
        <p className='mt-4 max-w-[62ch] text-lead text-ink'>{t.lead}</p>
      </div>
      {/* A title block of plain facts, as on a drawing. */}
      <dl className='m-0 grid grid-cols-2 overflow-hidden border-(length:--lw-stroke-line) border-ink bg-ground-raised text-ui'>
        {facts.map(([term, value], i) => (
          <div
            key={term}
            className={`-mb-px -me-px min-w-0 border-e border-b border-rule-strong px-3 pt-[7px] pb-[9px] ${i === facts.length - 1 ? 'col-span-2' : ''}`}
          >
            <dt className='text-[0.75rem] leading-snug text-ink-soft'>
              {term}
            </dt>
            <dd className='m-0 mt-0.5 font-semibold leading-snug'>{value}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
