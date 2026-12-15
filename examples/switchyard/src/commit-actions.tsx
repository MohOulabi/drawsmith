import {
  createMenuController,
  Menu,
  MenuContent,
  MenuItem,
  MenuSeparator,
} from '@ui-sdk/react/menu';
import {
  ArrowRightLeft,
  ArrowUpLeft,
  Cherry,
  Copy,
  FileText,
  GitCommitHorizontal,
  GitMerge,
  Undo2,
} from 'lucide-react';
import { type KeyboardEvent, type MouseEvent, useState } from 'react';
import { actionsFor } from './actions';
import { copyText } from './feedback';
import type { Commit, History, Operation, Request } from './history';

const itemSelector = '[data-drawsmith-kind="node"], [data-commit]';
function itemAt(target: EventTarget) {
  return target instanceof Element
    ? target.closest<HTMLElement | SVGElement>(itemSelector)
    : null;
}

export function useCommitMenu(history: History) {
  const [menu] = useState(() => createMenuController<Commit>());
  function open(target: EventTarget, point?: { x: number; y: number }) {
    const item = itemAt(target);
    if (!item) return false;
    const id = item.dataset.drawsmithId ?? item.dataset.commit;
    const payload = history.commits.find(c => c.key === id);
    if (!payload) return false;
    const box = item.getBoundingClientRect();
    const anchor = point ?? {
      x: box.right - 28,
      y: box.top + Math.min(28, box.height / 2),
    };
    const focus = item.querySelector<HTMLButtonElement>('.row-menu') ?? item;
    focus.focus({ preventScroll: true });
    void menu.open({ payload, anchor });
    return true;
  }
  return {
    menu,
    handlers: {
      onContextMenuCapture(event: MouseEvent) {
        if (open(event.target, { x: event.clientX, y: event.clientY })) {
          event.preventDefault();
          event.stopPropagation();
        }
      },
      onKeyDownCapture(event: KeyboardEvent) {
        if (
          (event.key === 'ContextMenu' ||
            (event.shiftKey && event.key === 'F10')) &&
          open(event.target)
        ) {
          event.preventDefault();
          event.stopPropagation();
        }
      },
      onClickCapture(event: MouseEvent) {
        if (!(event.target instanceof Element)) return;
        const button = event.target.closest(
          '[data-drawsmith-piece="more"],.row-menu'
        );
        if (!button) return;
        const rect = button.getBoundingClientRect();
        if (open(button, { x: rect.left, y: rect.bottom })) {
          event.preventDefault();
          event.stopPropagation();
        }
      },
    },
  };
}

interface MenuProps {
  menu: ReturnType<typeof useCommitMenu>['menu'];
  history: History;
  after: boolean;
  selected: string;
  inspect: (key: string) => void;
  choose: (commit: Commit, destination: string) => void;
  prepare: (request: Request) => void;
}

export function CommitActions({
  menu,
  history,
  after,
  selected,
  inspect,
  choose,
  prepare,
}: MenuProps) {
  return (
    <Menu controller={menu}>
      <MenuContent<Commit>
        className='pop commit-actions'
        align='start'
        sideOffset={4}
        aria-label='Commit actions'
      >
        {({ payload: c }) => {
          if (!c) return null;
          const parents = c.parents
            .map(id => history.commits.find(parent => parent.id === id))
            .filter(p => p !== undefined);
          const destinations = after ? [] : [...history.branches.keys()];
          const requests = destinations.flatMap(name =>
            actionsFor(history, c, name)
          );
          const first =
            requests.find(r => r.operation === 'merge') ??
            requests.find(r => r.operation === 'cherry-pick') ??
            requests[0];
          const selectedCommit = selected === c.key;
          function quick(
            operation: Operation,
            label: string,
            Icon: typeof GitMerge
          ) {
            const request = requests.find(r => r.operation === operation);
            return request ? (
              <MenuItem
                value={operation}
                className='option'
                onSelect={() => prepare(request)}
              >
                <Icon />
                {label}
                <small title={request.branch}>{request.branch}</small>
              </MenuItem>
            ) : null;
          }
          return (
            <>
              <div className='menu-title'>
                <code>
                  <GitCommitHorizontal aria-hidden='true' />
                  {c.id.slice(0, 9)}
                </code>
                <span>{c.subject}</span>
              </div>
              <MenuItem
                className='option'
                value='inspect'
                onSelect={() => inspect(c.key)}
              >
                <GitCommitHorizontal />
                {selectedCommit ? 'Collapse details' : 'Expand commit'}
              </MenuItem>
              {parents.map(parent => (
                <MenuItem
                  className='option'
                  value={`visit-${parent.id}`}
                  key={parent.id}
                  onSelect={() => {
                    if (selected !== parent.key) inspect(parent.key);
                  }}
                >
                  <ArrowUpLeft />
                  Go to parent<small>{parent.id.slice(0, 9)}</small>
                </MenuItem>
              ))}
              {first && (
                <>
                  <MenuSeparator />
                  <MenuItem
                    className='option'
                    value='choose'
                    onSelect={() =>
                      choose(
                        c,
                        first.operation === 'rebase'
                          ? first.target
                          : first.branch
                      )
                    }
                  >
                    <ArrowRightLeft />
                    Choose destination…
                  </MenuItem>
                  {quick('merge', 'Merge into', GitMerge)}
                  {quick('cherry-pick', 'Cherry-pick onto', Cherry)}
                  {quick('revert', 'Revert on', Undo2)}
                </>
              )}
              <MenuSeparator />
              <MenuItem
                className='option'
                value='id'
                onSelect={() => void copyText(c.id, 'Commit ID')}
              >
                <Copy />
                Copy commit ID
              </MenuItem>
              <MenuItem
                className='option'
                value='message'
                onSelect={() => void copyText(c.subject, 'Commit subject')}
              >
                <FileText />
                Copy subject
              </MenuItem>
            </>
          );
        }}
      </MenuContent>
    </Menu>
  );
}
