import { type KeyboardEvent, useEffect, useId, useRef, useState } from 'react';
import type { Snapshot } from '../data/health';
import { SERVICES, type Service, teamById } from '../data/system';
import { Glyph } from './glyphs';

/** Services whose name, id, team or runtime holds every word typed. */
export function matches(query: string, services = SERVICES): Service[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  return services
    .filter(s => {
      const hay =
        `${s.name} ${s.id} ${teamById(s.team)?.name ?? ''} ${s.runtime}`.toLowerCase();
      return words.every(w => hay.includes(w));
    })
    .slice(0, 8);
}

/**
 * A combobox: type, move through the matches with the arrow keys, Enter
 * goes to one. The slash key brings the page here from anywhere.
 */
export function Search({
  snapshot,
  onGo,
}: {
  snapshot: Snapshot;
  onGo: (id: string) => void;
}) {
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const [open, setOpen] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const list = useId();
  const found = matches(query);
  const shown = open && found.length > 0;

  useEffect(() => {
    const onKey = (event: globalThis.KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const typing =
        target?.closest('input, textarea, [contenteditable="true"]') !== null;
      if (event.key === '/' && !typing) {
        event.preventDefault();
        input.current?.focus();
        input.current?.select();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const go = (service: Service | undefined) => {
    if (!service) return;
    setOpen(false);
    setQuery(service.name);
    onGo(service.id);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      setOpen(true);
      const step = event.key === 'ArrowDown' ? 1 : -1;
      setActive(a =>
        found.length ? (a + step + found.length) % found.length : 0
      );
    } else if (event.key === 'Enter') {
      event.preventDefault();
      go(found[active]);
    } else if (event.key === 'Escape') {
      if (open && query) {
        event.preventDefault();
        setOpen(false);
      } else setQuery('');
    }
  };

  return (
    <div className='search'>
      <label className='search-field'>
        <Glyph name='search' />
        <span className='sr-only'>Find a service</span>
        <input
          ref={input}
          type='text'
          role='combobox'
          aria-autocomplete='list'
          aria-expanded={shown}
          aria-controls={list}
          aria-activedescendant={shown ? `${list}-${active}` : undefined}
          placeholder='Find a service'
          autoComplete='off'
          spellCheck={false}
          value={query}
          onChange={event => {
            setQuery(event.target.value);
            setActive(0);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => setOpen(false)}
          onKeyDown={onKeyDown}
        />
        <span className='key-hint' aria-hidden='true'>
          /
        </span>
      </label>
      <div
        id={list}
        role='listbox'
        aria-label='Matching services'
        className='search-list'
        hidden={!shown}
      >
        {found.map((service, i) => {
          const status = snapshot.readings.get(service.id)?.status ?? 'ok';
          return (
            // The input keeps the keyboard and points at the option it
            // means through aria-activedescendant, so an option takes no
            // focus and no keys of its own.
            // biome-ignore lint/a11y/useFocusableInteractive: see above
            // biome-ignore lint/a11y/useKeyWithClickEvents: see above
            <div
              key={service.id}
              id={`${list}-${i}`}
              role='option'
              aria-selected={i === active}
              className='search-option'
              onMouseDown={event => event.preventDefault()}
              onMouseEnter={() => setActive(i)}
              onClick={() => go(service)}
            >
              <span className='status-dot' data-status={status} />
              <span className='search-name'>{service.name}</span>
              <span className='search-team'>
                {teamById(service.team)?.name}
              </span>
              {status !== 'ok' && <span className='sr-only'>, {status}</span>}
            </div>
          );
        })}
      </div>
      {open && query && !found.length && (
        <p className='search-none' role='status'>
          No service matches “{query}”.
        </p>
      )}
    </div>
  );
}
