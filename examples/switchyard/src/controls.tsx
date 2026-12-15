import { Button } from '@ui-sdk/react/button';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from '@ui-sdk/react/dialog';
import { Radio, RadioGroup } from '@ui-sdk/react/radio';
import {
  ArrowDownToLine,
  ArrowLeftRight,
  ArrowRight,
  Check,
  Cherry,
  ChevronDown,
  GitBranch,
  GitCompareArrows,
  GitMerge,
  GitPullRequestArrow,
  ShieldCheck,
  Terminal,
  Upload,
  X,
} from 'lucide-react';
import { useState } from 'react';
import { CopyButton } from './commit-list';

import {
  type History,
  LOG_COMMAND,
  type Operation,
  type Plan,
  parseLog,
  type Request,
} from './history';

function Code({ value }: { value: string }) {
  return (
    <div className='code'>
      <code>{value.replace(' && git ', ' &&\ngit ')}</code>
      <CopyButton value={value} label='Copy command' />
    </div>
  );
}

export function ImportLog({ load }: { load: (history: History) => void }) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState('');
  return (
    <Dialog
      open={open}
      onOpenChange={next => {
        setOpen(next);
        setError('');
      }}
    >
      <DialogTrigger className='button import'>
        <Upload /> Import log
      </DialogTrigger>
      <DialogContent className='dialog'>
        <DialogTitle>Import Git history</DialogTitle>
        <DialogClose className='icon close' aria-label='Close'>
          <X />
        </DialogClose>
        <DialogDescription>
          Run this read-only command in your repository. It lists up to 80
          commits across local branches.
        </DialogDescription>
        <Code value={LOG_COMMAND} />
        <form
          onSubmit={event => {
            event.preventDefault();
            try {
              const history = parseLog(
                String(new FormData(event.currentTarget).get('log'))
              );
              load(history);
              setOpen(false);
            } catch (e) {
              setError(
                e instanceof Error ? e.message : 'Check the log format.'
              );
            }
          }}
        >
          <label>
            Paste the output
            <textarea
              name='log'
              rows={6}
              placeholder='Commit IDs, parents, branches and subjects…'
              spellCheck={false}
              aria-invalid={!!error}
              aria-describedby='problem'
            />
          </label>
          <p id='problem' role='alert'>
            {error}
          </p>
          <p>
            History stays in this tab. Importing replaces the current sandbox.
          </p>
          <Button type='submit' className='primary'>
            <ArrowDownToLine /> Load graph
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

const OPS = [
  { key: 'rebase', name: 'Rebase', icon: GitPullRequestArrow },
  { key: 'merge', name: 'Merge', icon: GitMerge },
  { key: 'cherry-pick', name: 'Cherry-pick', icon: Cherry },
] as const;

function Branch({
  label,
  value,
  names,
  change,
}: {
  label: string;
  value: string;
  names: string[];
  change: (name: string) => void;
}) {
  return (
    <label className='branch'>
      {label}
      <span>
        <GitBranch data-lane={names.indexOf(value) % 6} />
        <select value={value} onChange={e => change(e.target.value)}>
          {names.map(name => (
            <option key={name}>{name}</option>
          ))}
        </select>
        <ChevronDown />
      </span>
    </label>
  );
}

interface ControlsProps {
  history: History;
  request: Request;
  plan: Plan;
  after: boolean;
  change: (request: Request) => void;
  switchTo: (op: Operation) => void;
  preview: () => void;
  apply: () => void;
  inspect: (key: string) => void;
  selected: string;
}

export function Controls({
  history,
  request,
  plan,
  after,
  change,
  switchTo,
  preview,
  apply,
  inspect,
  selected,
}: ControlsProps) {
  const { operation, branch, target, pick } = request;
  const names = [...history.branches.keys()];
  const cherry = operation === 'cherry-pick';
  function swap() {
    change({ ...request, branch: target, target: branch });
  }
  return (
    <aside aria-label='Git operations'>
      <h2>
        <GitCompareArrows />
        Simulate a change
      </h2>
      <RadioGroup<Operation>
        className='ops'
        aria-label='Operation'
        value={operation}
        onValueChange={key => {
          if (key) switchTo(key);
        }}
      >
        {OPS.map(({ key, name, icon: Icon }) => (
          <Radio key={key} value={key}>
            <Icon />
            {name}
          </Radio>
        ))}
      </RadioGroup>
      <div className='fields'>
        <Branch
          label={operation === 'rebase' ? 'Rebase branch' : 'On branch'}
          names={names}
          value={branch}
          change={name =>
            name === target ? swap() : change({ ...request, branch: name })
          }
        />
        {cherry ? (
          <label className='branch'>
            Commit to pick
            <span>
              <Cherry />
              <select
                value={pick}
                onChange={e => change({ ...request, pick: e.target.value })}
              >
                {[...history.commits].reverse().map(c => (
                  <option value={c.id} key={c.id}>
                    {c.id} · {c.subject}
                  </option>
                ))}
              </select>
              <ChevronDown />
            </span>
          </label>
        ) : (
          <>
            <Button
              className='icon swap'
              onClick={swap}
              title='Swap branches'
              aria-label='Swap branches'
            >
              <ArrowLeftRight />
            </Button>
            <Branch
              label={operation === 'merge' ? 'Merge in' : 'Onto'}
              names={names}
              value={target}
              change={name =>
                name === branch ? swap() : change({ ...request, target: name })
              }
            />
          </>
        )}
      </div>
      <div
        className='impact'
        data-lane={names.indexOf(operation === 'merge' ? target : branch) % 6}
      >
        <h3>
          {plan.issue
            ? 'Check selection'
            : operation === 'rebase'
              ? 'Commits to replay'
              : cherry
                ? 'Selected commit'
                : 'Incoming commits'}
        </h3>
        <p aria-live='polite'>{plan.issue ?? plan.summary}</p>
        {plan.affected.length > 0 && (
          <ul>
            {plan.affected.map((c, i) => {
              const next =
                after && operation === 'rebase' ? plan.created[i] : c;
              return (
                <li key={c.key}>
                  <Button
                    className={selected === next.key ? 'chosen' : ''}
                    onClick={() => inspect(next.key)}
                  >
                    <span title={c.subject}>{c.subject}</span>
                    <code>
                      {next.id !== c.id && <small>{c.id.slice(0, 9)} → </small>}
                      {next.id.slice(0, 9)}
                    </code>
                  </Button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
      <footer>
        {plan.command && (
          <>
            <h3>
              <Terminal /> Git command
            </h3>
            <Code key={plan.command} value={plan.command} />
          </>
        )}
        {!plan.issue && !plan.command && (
          <p>This commit only exists in the sandbox.</p>
        )}
        <Button
          className='primary'
          disabled={!!plan.issue}
          onClick={after ? apply : preview}
        >
          {after ? (
            <>
              <Check />
              Keep in sandbox
            </>
          ) : (
            <>
              Preview {operation}
              <ArrowRight />
            </>
          )}
        </Button>
        <p className='disclaimer'>
          <ShieldCheck />
          No changes are made to your repository.
        </p>
      </footer>
    </aside>
  );
}
