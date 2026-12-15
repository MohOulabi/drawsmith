import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxItemIndicator,
  ComboboxList,
  ComboboxTrigger,
} from '@ui-sdk/react/combobox';
import { Menu, MenuContent, MenuItem, MenuTrigger } from '@ui-sdk/react/menu';
import {
  Select,
  SelectContent,
  SelectEmpty,
  SelectInput,
  SelectItem,
  SelectItemIndicator,
  SelectList,
  SelectTrigger,
} from '@ui-sdk/react/select';
import {
  Check,
  ChevronDown,
  ChevronsUpDown,
  FolderGit2,
  GitBranch,
  GitCommitHorizontal,
  Search,
} from 'lucide-react';
import { useState } from 'react';
import { graph } from './graph';
import {
  type History,
  OPERATIONS,
  type Operation,
  supportsOperation,
} from './history';
import { SCENARIO_IDS, SCENARIOS, type ScenarioId } from './scenarios';

export const ACTIONS: Record<Operation, [string, string]> = {
  rebase: ['Rebase', 'Replay commits on a new base'],
  merge: ['Merge', 'Join both histories with a commit'],
  'cherry-pick': ['Cherry-pick', 'Copy a single change'],
  squash: ['Squash merge', 'Combine changes in one commit'],
  revert: ['Revert', 'Undo a change with a new commit'],
};

// Each small diagram describes the resulting parent links.
export function MiniGraph({ op }: { op: Operation }) {
  const joined = op === 'merge';
  const rebased = op === 'rebase';
  const inverse = op === 'revert';
  const fork = rebased ? 34 : 9;
  return (
    <svg
      className='mini'
      width='58'
      height='34'
      viewBox='0 0 58 34'
      aria-hidden='true'
      fill='none'
      strokeWidth='2.1'
      strokeLinecap='round'
    >
      <path stroke='var(--accent)' d={rebased ? 'M5 25H34' : 'M5 25H53'} />
      {!inverse && (
        <path
          stroke='var(--teal)'
          d={`M${fork} 25c10 0 4-17 15-17H${rebased ? 53 : 38}${joined ? 'c11 0 4 17 15 17' : ''}`}
        />
      )}
      {op === 'cherry-pick' && (
        <path
          stroke='var(--orange)'
          strokeDasharray='2 4'
          d='M38 8Q53 8 53 25'
        />
      )}
      {op === 'squash' && (
        <path
          stroke='var(--teal)'
          strokeDasharray='2 4'
          d='M24 8Q38 22 53 25M38 8Q53 9 53 25'
        />
      )}
      {inverse && (
        <path stroke='var(--orange)' d='M53 19C53 3 30 3 30 16m-4-3 4 4 4-4' />
      )}
      <g stroke='var(--accent)' fill='var(--paper)'>
        <circle cx='5' cy='25' r='3.2' />
        <circle cx={rebased ? 20 : 28} cy='25' r='3.2' />
        <circle cx={rebased ? 34 : 53} cy='25' r='3.5' fill='var(--accent)' />
      </g>
      {!inverse && (
        <g stroke='var(--teal)' fill='var(--paper)'>
          {!rebased && <circle cx='24' cy='8' r='3.2' />}
          <circle cx={rebased ? 53 : 38} cy='8' r='3.5' fill='var(--teal)' />
        </g>
      )}
    </svg>
  );
}

// Condense the actual parent topology of each lesson into a small preview.
function ScenarioPreview({ history }: { history: History }) {
  const doc = graph(history, '', false);
  const positions = doc.nodes.map(n => ({
    id: n.id,
    lane: Number(n.meta?.lane),
    x: (n.x ?? 0) + (n.w ?? 0) / 2,
    y: (n.y ?? 0) + (n.h ?? 0) / 2,
    tip: Boolean(n.meta?.ref),
  }));
  const minX = Math.min(...positions.map(p => p.x)),
    minY = Math.min(...positions.map(p => p.y));
  const w = Math.max(1, Math.max(...positions.map(p => p.x)) - minX);
  const h = Math.max(1, Math.max(...positions.map(p => p.y)) - minY);
  const points = new Map(
    positions.map(p => [
      p.id,
      { ...p, x: 5 + (64 * (p.x - minX)) / w, y: 6 + (30 * (p.y - minY)) / h },
    ])
  );
  return (
    <svg className='sample-graph' viewBox='0 0 74 42' aria-hidden='true'>
      {doc.edges.map(edge => {
        const a = points.get(edge.from),
          b = points.get(edge.to);
        if (!a || !b) return null;
        const middle = (a.x + b.x) / 2;
        return (
          <path
            key={edge.id}
            d={`M${a.x} ${a.y}C${middle} ${a.y} ${middle} ${b.y} ${b.x} ${b.y}`}
            data-lane={edge.meta?.lane}
            fill='none'
            stroke='var(--track)'
            strokeWidth='1.8'
          />
        );
      })}
      {[...points.values()].map(p => (
        <circle
          key={p.id}
          data-lane={p.lane}
          cx={p.x}
          cy={p.y}
          r={p.tip ? 3.25 : 2.65}
          stroke='var(--track)'
          strokeWidth='1.7'
          fill={p.tip ? 'var(--track)' : 'var(--paper)'}
        />
      ))}
    </svg>
  );
}

export function ScenarioMenu({
  current,
  imported,
  choose,
}: {
  current: ScenarioId;
  imported: boolean;
  choose: (id: ScenarioId) => void;
}) {
  return (
    <Menu>
      <MenuTrigger className='scenario' title='Choose scenario'>
        <span className='sr'>Choose scenario</span>
        <FolderGit2 />
        <span>{imported ? 'Imported history' : SCENARIOS[current].name}</span>
        {!imported && <span className='sample'>Sample</span>}
        <ChevronsUpDown />
      </MenuTrigger>
      <MenuContent className='pop scenarios' align='start' sideOffset={8}>
        <div className='menu-title'>Sample histories</div>
        {SCENARIO_IDS.map(id => {
          const s = SCENARIOS[id];
          return (
            <MenuItem
              className='option'
              data-current={current === id && !imported}
              key={id}
              value={id}
              onSelect={() => choose(id)}
            >
              <ScenarioPreview history={s.history} />
              <span className='pair'>
                <b>{s.name}</b>
                <small>{s.task}</small>
              </span>
              {current === id && !imported && <Check />}
            </MenuItem>
          );
        })}
        <p>Choosing a sample starts a new sandbox.</p>
      </MenuContent>
    </Menu>
  );
}

export function OperationSelect({
  history,
  value,
  choose,
}: {
  history: History;
  value: Operation;
  choose: (next: Operation) => void;
}) {
  return (
    <Select<Operation>
      value={value}
      onValueChange={next => {
        if (next) choose(next);
      }}
    >
      <SelectTrigger
        className='operation'
        aria-label={`Operation, ${ACTIONS[value][0]}`}
      >
        <MiniGraph op={value} />
        <span className='pair'>
          <b>{ACTIONS[value][0]}</b>
          <small>{ACTIONS[value][1]}</small>
        </span>
        <ChevronDown />
      </SelectTrigger>
      <SelectContent className='pop options' align='start' sideOffset={6}>
        {OPERATIONS.map(op => (
          <SelectItem
            key={op}
            className='option'
            value={op}
            disabled={!supportsOperation(history, op)}
            label={ACTIONS[op][0]}
          >
            <MiniGraph op={op} />
            <span className='pair'>
              <b>{ACTIONS[op][0]}</b>
              <small>
                {supportsOperation(history, op)
                  ? ACTIONS[op][1]
                  : op === 'cherry-pick'
                    ? 'No commits outside this branch'
                    : 'Requires a second branch'}
              </small>
            </span>
            <SelectItemIndicator>
              <Check />
            </SelectItemIndicator>
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

interface FieldProps {
  label: string;
  value: string;
  history: History;
  change: (value: string) => void;
}

export function BranchSelect({
  label,
  value,
  history,
  change,
  filter = false,
  names: subset,
}: FieldProps & { filter?: boolean; names?: string[] }) {
  const names = subset ? [...subset] : [...history.branches.keys()];
  const all = 'All branches';
  if (filter) names.unshift(all);
  return (
    <div className={filter ? 'list-filter' : 'branch'}>
      {!filter && <span>{label}</span>}
      <Select<string>
        value={value}
        onValueChange={name => {
          if (name) change(name);
        }}
      >
        <SelectTrigger
          className={filter ? 'filter' : 'field'}
          aria-label={`${label}, ${value}`}
          data-lane={[...history.branches.keys()].indexOf(value) % 6}
        >
          <GitBranch />
          <code>{value}</code>
          {!filter && <small>{history.branches.get(value)?.slice(0, 8)}</small>}
          <ChevronDown />
        </SelectTrigger>
        <SelectContent className='pop branches' sideOffset={5} align='start'>
          <div className='lookup'>
            <Search />
            <SelectInput
              aria-label='Find a branch'
              placeholder='Find a branch…'
            />
          </div>
          <SelectEmpty className='no-result'>No matching branches</SelectEmpty>
          <SelectList className='choices'>
            {names.map(name => (
              <SelectItem
                className='option'
                key={name}
                value={name}
                label={name}
                data-lane={[...history.branches.keys()].indexOf(name) % 6}
              >
                <GitBranch />
                <code>{name}</code>
                <small>{history.branches.get(name)}</small>
                <SelectItemIndicator>
                  <Check />
                </SelectItemIndicator>
              </SelectItem>
            ))}
          </SelectList>
        </SelectContent>
      </Select>
    </div>
  );
}

export function CommitPicker({ label, value, history, change }: FieldProps) {
  const [field, setField] = useState<HTMLDivElement | null>(null);
  const commits = [...history.commits].reverse();
  const items = commits.map(c => ({
    value: c.id,
    label: `${c.id}  ${c.subject}`,
  }));
  return (
    <div className='branch'>
      <span>{label}</span>
      <Combobox<string>
        value={value}
        items={items}
        onValueChange={id => {
          if (id) change(id);
        }}
      >
        <div className='field' ref={setField}>
          <GitCommitHorizontal />
          <ComboboxInput
            aria-label={label}
            placeholder='Search by ID or message…'
          />
          <ComboboxTrigger aria-label='Show commits'>
            <ChevronDown />
          </ComboboxTrigger>
        </div>
        <ComboboxContent
          anchor={field}
          className='pop commits'
          sideOffset={5}
          align='start'
        >
          <ComboboxEmpty className='no-result'>
            No matching commits
          </ComboboxEmpty>
          <ComboboxList className='choices'>
            {commits.map(c => (
              <ComboboxItem
                className='option'
                key={c.key}
                value={c.id}
                label={`${c.id}  ${c.subject}`}
              >
                <GitCommitHorizontal />
                <span className='pair'>
                  <b>{c.subject}</b>
                  <small>
                    {c.id} · {c.author}
                  </small>
                </span>
                <ComboboxItemIndicator>
                  <Check />
                </ComboboxItemIndicator>
              </ComboboxItem>
            ))}
          </ComboboxList>
        </ComboboxContent>
      </Combobox>
    </div>
  );
}
