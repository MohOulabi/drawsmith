import { Button } from '@ui-sdk/react/button';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  GitBranch,
  Search,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { lanes } from './graph';
import type { History } from './history';

export function CopyButton({ value, label }: { value: string; label: string }) {
  const [result, setResult] = useState('');
  useEffect(() => {
    if (!result) return;
    const timer = setTimeout(() => setResult(''), 2400);
    return () => clearTimeout(timer);
  }, [result]);
  return (
    <Button
      className='icon copy'
      title={result || label}
      aria-label={result || label}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(value);
          setResult('Copied');
        } catch {
          setResult('Select and copy manually');
        }
      }}
    >
      {result === 'Copied' ? <Check /> : <Copy />}
      <span className='sr' role='status'>
        {result}
      </span>
    </Button>
  );
}

function Author({ name }: { name: string }) {
  const initials = name
    .split(/\s+/)
    .slice(0, 2)
    .map(part => part[0])
    .join('')
    .toUpperCase();
  return (
    <span className='author'>
      <span aria-hidden='true' data-tone={name.charCodeAt(0) % 5}>
        {initials}
      </span>
      {name}
    </span>
  );
}

export function CommitList({
  history,
  selected,
  inspect,
}: {
  history: History;
  selected: string;
  inspect: (key: string) => void;
}) {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(true);
  const activeRow = useRef<HTMLLIElement>(null);
  const tracks = useMemo(() => lanes(history), [history]);
  const names = [...history.branches.keys()];
  const term = query.trim().toLowerCase();
  const commits = [...history.commits]
    .reverse()
    .filter(c =>
      [c.id, c.subject, c.author, names[tracks.get(c.id) ?? 0]]
        .join(' ')
        .toLowerCase()
        .includes(term)
    );
  useEffect(() => {
    const row = activeRow.current;
    const list = row?.parentElement?.parentElement;
    if (selected && row && list) {
      const top =
        row.getBoundingClientRect().top - list.getBoundingClientRect().top;
      if (top < 0 || top + row.offsetHeight > list.clientHeight)
        list.scrollTop += top - (list.clientHeight - row.offsetHeight) / 2;
    }
  }, [selected]);
  return (
    <section className='history' aria-label='Commit history' data-open={open}>
      <div className='list-head'>
        <Button
          aria-expanded={open}
          aria-controls='commit-log'
          onClick={() => setOpen(!open)}
        >
          {open ? <ChevronDown /> : <ChevronUp />} Commits{' '}
          <span className='count'>{commits.length}</span>
        </Button>
        {open && (
          <div className='search'>
            <Search />
            <input
              type='text'
              aria-label='Find commits'
              placeholder='Find a commit…'
              value={query}
              onChange={e => setQuery(e.target.value)}
            />
            {query && (
              <Button
                className='icon'
                aria-label='Clear search'
                onClick={() => setQuery('')}
              >
                <X />
              </Button>
            )}
          </div>
        )}
      </div>
      <div id='commit-log' hidden={!open}>
        <ul>
          {commits.map(c => {
            const lane = tracks.get(c.id) ?? 0;
            const name = names[lane];
            return (
              <li
                key={c.key}
                ref={selected === c.key ? activeRow : null}
                data-selected={c.key === selected}
              >
                <Button
                  className='entry'
                  aria-pressed={c.key === selected}
                  onClick={() => inspect(c.key)}
                >
                  <span className='subject' title={c.subject}>
                    <span className='marker' data-lane={lane % 6} />
                    {c.subject}
                  </span>
                  <span className='ref' data-lane={lane % 6}>
                    {name && (
                      <>
                        <GitBranch />
                        {name}
                      </>
                    )}
                  </span>
                  <Author name={c.author} />
                  <code>{c.id.slice(0, 8)}</code>
                </Button>
                <CopyButton value={c.id} label={`Copy commit ID ${c.id}`} />
              </li>
            );
          })}
        </ul>
        {!commits.length && (
          <p role='status'>
            No matching commits. Try a branch name, author or ID.
          </p>
        )}
      </div>
    </section>
  );
}
