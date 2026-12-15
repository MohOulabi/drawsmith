import { Button } from '@ui-sdk/react/button';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from '@ui-sdk/react/dialog';
import {
  ArrowDownToLine,
  ArrowDownUp,
  ArrowLeft,
  Check,
  CircleAlert,
  GitCommitHorizontal,
  Layers,
  LoaderCircle,
  Play,
  ShieldCheck,
  Terminal,
  Upload,
  X,
} from 'lucide-react';
import type { ReactNode, RefObject } from 'react';
import { useRef, useState } from 'react';
import { CopyButton } from './commit-list';
import {
  type History,
  LOG_COMMAND,
  type Operation,
  type Plan,
  parseLog,
  type Request,
} from './history';
import { BranchSelect, CommitPicker, OperationSelect } from './pickers';

function Code({ value }: { value: string }) {
  return (
    <div className='code'>
      <code>
        {value.split(' && ').map((cmd, i) => (
          <span key={cmd}>
            {i > 0 && ' &&\n'}
            <b>git</b> {cmd.slice(4)}
          </span>
        ))}
      </code>
      <CopyButton value={value} label='Copy command' />
    </div>
  );
}

export function ImportLog({ load }: { load: (history: History) => void }) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState('');
  const pending = useRef<History | null>(null);
  const [parsed, setParsed] = useState<History>();
  function check(value: string) {
    try {
      setParsed(value.trim() ? parseLog(value) : undefined);
      setError('');
    } catch (e) {
      setParsed(undefined);
      setError(e instanceof Error ? e.message : 'Check the log format.');
    }
  }
  return (
    <Dialog
      open={open}
      onOpenChangeComplete={shown => {
        if (!shown && pending.current) {
          load(pending.current);
          pending.current = null;
        }
      }}
      onOpenChange={next => {
        setOpen(next);
        if (next) {
          setError('');
          setParsed(undefined);
        }
      }}
    >
      <DialogTrigger className='button import' aria-label='Import log'>
        <Upload />
        <span>Import log</span>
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
            if (!parsed) {
              if (!error)
                setError('Paste the output of the Git command first.');
              event.currentTarget.querySelector('textarea')?.focus();
              return;
            }
            pending.current = parsed;
            setOpen(false);
          }}
        >
          <label htmlFor='log'>Paste the output</label>
          <textarea
            id='log'
            name='log'
            onChange={event => check(event.currentTarget.value)}
            rows={6}
            placeholder='Commit IDs, parents, branches and subjects…'
            spellCheck={false}
            aria-invalid={!!error}
            aria-describedby='problem'
          />
          {parsed && (
            <p className='log-summary' role='status'>
              <Check aria-hidden='true' />
              {parsed.commits.length}{' '}
              {parsed.commits.length === 1 ? 'commit' : 'commits'} ·{' '}
              {parsed.branches.size}{' '}
              {parsed.branches.size === 1 ? 'branch' : 'branches'}
            </p>
          )}
          <p id='problem' role='alert'>
            {error}
          </p>
          <p>
            {parsed?.branches.size === 1
              ? 'You can inspect commits and preview a revert. Merging and rebasing need another local branch.'
              : 'History stays in this tab. Loading replaces the current sandbox.'}
          </p>
          <Button type='submit' className='primary'>
            <ArrowDownToLine /> Load graph
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

interface ControlsProps {
  panel: RefObject<HTMLElement | null>;
  back: () => void;
  tools: ReactNode;
  history: History;
  request: Request;
  plan: Plan;
  after: boolean;
  change: (request: Request) => void;
  switchTo: (op: Operation) => void;
  busy: string;
  preview: () => Promise<void>;
  apply: () => Promise<void>;
  inspect: (key: string) => void;
  selected: string;
}

export function Controls({
  panel,
  back,
  tools,
  history,
  request,
  plan,
  after,
  change,
  switchTo,
  busy,
  preview,
  apply,
  inspect,
  selected,
}: ControlsProps) {
  const { operation, branch, target, pick } = request;
  const names = [...history.branches.keys()];
  const tip =
    plan.upToDate &&
    history.commits.find(c => c.id === history.branches.get(branch));
  const cherry = operation === 'cherry-pick';
  const single = cherry || operation === 'revert';
  const rebase = operation === 'rebase';
  const sourceFirst = !rebase && !single;
  const first = sourceFirst ? target : branch;
  const second = sourceFirst ? branch : target;
  function swap() {
    change({ ...request, branch: target, target: branch });
  }
  return (
    <aside ref={panel} aria-label='Git operations' data-after={after}>
      <div className='panel-head'>
        <h2>
          <Layers />
          {after ? 'Preview' : 'Simulation'}
        </h2>
        {tools}
      </div>
      <div className='panel-body'>
        <div className='op-field'>
          <span className='sr'>Operation</span>
          <OperationSelect
            history={history}
            value={operation}
            choose={switchTo}
          />
        </div>
        <div className='fields'>
          <BranchSelect
            label={
              single ? 'On branch' : rebase ? 'Rebase branch' : 'From branch'
            }
            value={first}
            history={history}
            change={name =>
              name === second
                ? swap()
                : change({
                    ...request,
                    [sourceFirst ? 'target' : 'branch']: name,
                  })
            }
          />
          {single ? (
            <CommitPicker
              label={cherry ? 'Commit to pick' : 'Commit to revert'}
              value={pick}
              history={history}
              change={id => change({ ...request, pick: id })}
            />
          ) : (
            <>
              <button
                type='button'
                className='swap'
                onClick={swap}
                title='Swap branches'
                aria-label='Swap branches'
              >
                <ArrowDownUp />
                Swap
              </button>
              <BranchSelect
                label={rebase ? 'Onto' : 'Into branch'}
                value={second}
                history={history}
                change={name =>
                  name === first
                    ? swap()
                    : change({
                        ...request,
                        [sourceFirst ? 'branch' : 'target']: name,
                      })
                }
              />
            </>
          )}
        </div>
        <div
          className='impact'
          data-lane={names.indexOf(single || rebase ? branch : target) % 6}
        >
          <h3>
            {tip ? (
              <>
                <Check className='complete' />
                Up to date
              </>
            ) : plan.issue ? (
              <>
                <CircleAlert />
                Check selection
              </>
            ) : operation === 'rebase' ? (
              'Commits to replay'
            ) : single ? (
              'Selected commit'
            ) : (
              'Incoming commits'
            )}
            {!!plan.affected.length && (
              <span className='count'>{plan.affected.length}</span>
            )}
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
                      <GitCommitHorizontal />
                      <span title={c.subject}>{c.subject}</span>
                      <code>
                        {next.id !== c.id && (
                          <small>{c.id.slice(0, 9)} → </small>
                        )}
                        {next.id.slice(0, 9)}
                      </code>
                    </Button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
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
        <div className='confirm'>
          {after && (
            <Button
              className='button back'
              onClick={back}
              aria-label='Back to before'
            >
              <ArrowLeft />
              Back
            </Button>
          )}
          {tip ? (
            <Button
              className='button inspect-tip'
              onClick={() => inspect(tip.key)}
            >
              <GitCommitHorizontal />{' '}
              {selected === tip.key ? 'Close branch tip' : 'Inspect branch tip'}
            </Button>
          ) : (
            <Button
              className='primary'
              disabled={!!plan.issue}
              aria-busy={!!busy}
              pendingAnnouncement=''
              onClick={after ? apply : preview}
            >
              {busy ? (
                <>
                  <LoaderCircle className='working' />
                  {busy}…
                </>
              ) : after ? (
                <>
                  <Check />
                  Keep in sandbox
                </>
              ) : (
                <>
                  <Play fill='currentColor' />
                  Preview {operation === 'squash' ? 'squash merge' : operation}
                </>
              )}
            </Button>
          )}
        </div>
        <p className='disclaimer'>
          <ShieldCheck />
          Simulated locally. Your repo stays untouched.
        </p>
      </footer>
    </aside>
  );
}
