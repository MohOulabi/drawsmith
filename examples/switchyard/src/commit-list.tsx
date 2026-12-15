import { Button } from '@ui-sdk/react/button';
import {
  Collapsible,
  CollapsiblePanel,
  CollapsibleTrigger,
} from '@ui-sdk/react/collapsible';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Ellipsis,
  GitBranch,
  History as HistoryIcon,
  Search,
  X,
} from 'lucide-react';
import {
  type CSSProperties,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { tipsAt } from './actions';
import { copyText } from './feedback';
import { lanes } from './graph';
import { ancestors, type History } from './history';
import { HistoryTree, logTree } from './history-tree';
import { BranchSelect } from './pickers';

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
        const ok = await copyText(
          value,
          label === 'Copy command' ? 'Command' : 'Commit ID'
        );
        setResult(ok ? 'Copied' : 'Select and copy manually');
      }}
    >
      {result === 'Copied' ? <Check /> : <Copy />}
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
  const [branch, setBranch] = useState('All branches');
  const input = useRef<HTMLInputElement>(null);
  const tip = history.branches.get(branch);
  const reachable = useMemo(
    () => (tip ? ancestors(history, tip) : undefined),
    [history, tip]
  );
  const [open, setOpen] = useState(true);
  const activeRow = useRef<HTMLLIElement>(null);
  const tracks = useMemo(() => lanes(history), [history]);
  const names = [...history.branches.keys()];
  const term = query.trim().toLowerCase();
  const commits = [...history.commits]
    .reverse()
    .filter(
      c =>
        (!reachable || reachable.has(c.id)) &&
        [c.id, c.subject, c.author, names[tracks.get(c.id) ?? 0]]
          .join(' ')
          .toLowerCase()
          .includes(term)
    );
  const tree = logTree(commits, tracks);
  useEffect(() => {
    function find(event: KeyboardEvent) {
      if (
        event.key !== '/' ||
        event.ctrlKey ||
        event.metaKey ||
        event.altKey ||
        event.defaultPrevented ||
        event.target instanceof HTMLInputElement ||
        event.target instanceof HTMLTextAreaElement ||
        document.querySelector('dialog[open],.pop:popover-open')
      )
        return;
      event.preventDefault();
      event.stopPropagation();
      setOpen(true);
      if (input.current) input.current.focus();
      else requestAnimationFrame(() => input.current?.focus());
    }
    window.addEventListener('keydown', find, true);
    return () => window.removeEventListener('keydown', find, true);
  }, []);
  useEffect(() => {
    const row = activeRow.current;
    const list = row?.closest('#commit-log');
    if (open && selected && row && list) {
      const top =
        row.getBoundingClientRect().top - list.getBoundingClientRect().top;
      if (top < 0 || top + row.offsetHeight > list.clientHeight)
        list.scrollTop += top - (list.clientHeight - row.offsetHeight) / 2;
    }
  }, [selected, open]);
  return (
    <Collapsible
      open={open}
      onOpenChange={setOpen}
      className='history'
      data-expanded={open}
      render={<section aria-label='Commit history' />}
    >
      <div className='list-head'>
        <Button
          aria-expanded={open}
          aria-controls='commit-log'
          onClick={() => setOpen(!open)}
        >
          <HistoryIcon /> Commits{' '}
          <span className='count'>{commits.length}</span>
        </Button>
        {open && (
          <div className='filters'>
            <BranchSelect
              history={history}
              label='Filter by branch'
              value={branch}
              change={setBranch}
              filter
            />
            <div className='search'>
              <Search />
              <input
                ref={input}
                type='text'
                aria-keyshortcuts='/'
                onKeyDown={event => {
                  if (event.key === 'Escape') {
                    setQuery('');
                    event.currentTarget.blur();
                  }
                  if (event.key === 'Enter' && commits[0])
                    inspect(commits[0].key);
                }}
                aria-label='Find commits'
                placeholder='Find a commit…'
                value={query}
                onChange={e => setQuery(e.target.value)}
              />
              {!query && <kbd>/</kbd>}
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
          </div>
        )}
        <CollapsibleTrigger
          className='collapse'
          aria-label={`${open ? 'Collapse' : 'Expand'} commit history`}
          title={`${open ? 'Collapse' : 'Expand'} commit history`}
        >
          <span>{open ? 'Collapse' : 'Expand'}</span>
          {open ? <ChevronDown /> : <ChevronUp />}
        </CollapsibleTrigger>
      </div>
      <CollapsiblePanel id='commit-log' keepMounted>
        <div
          className='log-table'
          style={{ '--rails': `${tree.width}px` } as CSSProperties}
        >
          <HistoryTree
            tree={tree}
            active={commits.find(c => c.key === selected)?.id}
          />
          <ul>
            {commits.map(c => {
              const lane = tracks.get(c.id) ?? 0;
              const refs = tipsAt(history, c.id);
              const name = refs.length ? refs.join(', ') : '';
              return (
                <li
                  key={c.key}
                  data-commit={c.key}
                  data-lane={lane % 6}
                  ref={selected === c.key ? activeRow : null}
                  data-selected={c.key === selected}
                >
                  <Button
                    className='entry'
                    aria-pressed={c.key === selected}
                    onClick={() => inspect(c.key)}
                  >
                    <span className='subject' title={c.subject}>
                      {c.subject}
                    </span>
                    <span className='ref' title={name}>
                      {name && (
                        <>
                          <GitBranch />
                          <span>{name}</span>
                        </>
                      )}
                    </span>
                    <Author name={c.author} />
                    <span className='stat'>
                      {c.stats ? (
                        <>
                          <b>+{c.stats.added}</b>
                          <i>−{c.stats.removed}</i>
                        </>
                      ) : c.original ? (
                        `From ${c.original.slice(0, 7)}`
                      ) : c.parents.length > 1 ? (
                        'Merge'
                      ) : c.id.startsWith('new-') ? (
                        'Simulated'
                      ) : (
                        ''
                      )}
                    </span>
                    <code>{c.id.slice(0, 8)}</code>
                  </Button>
                  <CopyButton value={c.id} label={`Copy commit ID ${c.id}`} />
                  <Button
                    className='icon row-menu'
                    aria-label={`Actions for ${c.subject}`}
                    title='Commit actions'
                    aria-haspopup='menu'
                  >
                    <Ellipsis />
                  </Button>
                </li>
              );
            })}
          </ul>
        </div>
        {!commits.length && (
          <p role='status'>
            No matching commits. Try a branch name, author or ID.
          </p>
        )}
      </CollapsiblePanel>
    </Collapsible>
  );
}
