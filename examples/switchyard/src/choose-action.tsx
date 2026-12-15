import { Button } from '@ui-sdk/react/button';
import {
  Drawer,
  DrawerBackdrop,
  DrawerClose,
  DrawerContent,
  DrawerDescription,
  DrawerTitle,
} from '@ui-sdk/react/drawer';
import {
  ArrowRight,
  GitBranch,
  GitCommitHorizontal,
  ShieldCheck,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { actionsFor, tipsAt } from './actions';
import { type Commit, type History, plan, type Request } from './history';
import { ACTIONS, BranchSelect, MiniGraph } from './pickers';

export interface Transfer {
  commit: Commit;
  destination: string;
}

export function ChooseAction({
  history,
  transfer,
  preview,
  cancel,
  move,
}: {
  history: History;
  transfer: Transfer;
  preview: (request: Request) => void;
  cancel: () => void;
  move: (destination: string) => void;
}) {
  const { commit, destination } = transfer;
  const sources = tipsAt(history, commit.id);
  const [source, setSource] = useState(sources[0]);
  const choices = actionsFor(history, commit, destination, source);
  const [open, setOpen] = useState(false);
  const pending = useRef<Request | null>(null);
  const branches = [...history.branches.keys()];
  useEffect(() => {
    setOpen(true);
  }, []);
  return (
    <Drawer
      open={open}
      side='right'
      onOpenChange={setOpen}
      onOpenChangeComplete={shown => {
        if (!shown) {
          if (pending.current) preview(pending.current);
          else cancel();
        }
      }}
    >
      <DrawerBackdrop className='review-shade' />
      <DrawerContent className='review'>
        <div className='panel-head'>
          <DrawerTitle>Choose an action</DrawerTitle>
          <DrawerClose className='icon' aria-label='Cancel action'>
            <X />
          </DrawerClose>
        </div>
        <div className='panel-body'>
          <div className='route-summary'>
            <div className='route-refs'>
              <code data-lane={branches.indexOf(source) % 6}>
                {source ? <GitBranch /> : <GitCommitHorizontal />}
                {source || commit.id}
              </code>
              <ArrowRight />
              <code data-lane={branches.indexOf(destination) % 6}>
                <GitBranch />
                {destination}
              </code>
            </div>
            <DrawerDescription>
              <span>{commit.subject}</span>
              <code>{commit.id}</code>
            </DrawerDescription>
          </div>
          {sources.length > 1 && (
            <BranchSelect
              history={history}
              value={source}
              change={setSource}
              names={sources}
              label='Source branch'
            />
          )}
          <BranchSelect
            history={history}
            value={destination}
            change={move}
            label='Destination'
          />
          <div className='impact'>
            <h3>Preview an operation</h3>
            {!choices.length && (
              <p role='status'>
                No supported action for this pair. Choose a different branch.
              </p>
            )}
            {choices.map(request => {
              const { operation } = request;
              const count = plan(history, request).affected.length;
              const changes = `${count} ${count === 1 ? 'commit' : 'commits'}`;
              const description = {
                merge: `Join ${changes} to ${destination} with a merge commit.`,
                rebase: count
                  ? `Replay ${changes} from ${source} onto ${destination}.`
                  : `Fast-forward ${source} to ${destination}.`,
                squash: `Combine ${changes} into one on ${destination}.`,
                'cherry-pick': `Copy only ${commit.id} onto ${destination}.`,
                revert: `Undo ${commit.id} on ${destination} with a new commit.`,
              }[operation];
              return (
                <Button
                  key={operation}
                  className='route-action'
                  onClick={() => {
                    pending.current = request;
                    setOpen(false);
                  }}
                >
                  <MiniGraph op={operation} />
                  <span className='pair'>
                    <b>{ACTIONS[operation][0]}</b>
                    <small>{description}</small>
                  </span>
                  <ArrowRight />
                </Button>
              );
            })}
          </div>
        </div>
        <footer>
          <DrawerClose className='button cancel'>Cancel</DrawerClose>
          <p className='disclaimer'>
            <ShieldCheck />
            Preview first. Nothing runs in your repository.
          </p>
        </footer>
      </DrawerContent>
    </Drawer>
  );
}
