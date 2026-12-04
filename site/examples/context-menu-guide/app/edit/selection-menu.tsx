'use client';

import { useCommand, useContextMenu } from '@drawsmith/react/edit';
import { useCallback } from 'react';

export function SelectionMenu() {
  // [!mark request:4] [!note Using this hook keeps the browser's own menu shut over the canvas.]
  const { request, close } = useContextMenu();
  const duplicate = useCommand('duplicate');
  const remove = useCommand('deleteElements');
  const tidy = useCommand('tidy');

  // [!mark open:10] [!note React runs this when the menu is put on the page, and the function it returns when it is taken off.]
  const opened = useCallback(
    (menu: HTMLDivElement | null) => {
      if (!menu) return;
      if (!menu.matches(':popover-open')) menu.showPopover();
      menu.querySelector('button')?.focus();
      window.addEventListener('scroll', close, true);
      return () => window.removeEventListener('scroll', close, true);
    },
    [close]
  );

  if (!request) return null;
  const run = (command: { run: () => unknown }) => {
    command.run();
    close();
  };
  return (
    // [!mark menu:17]
    <div
      key={`${request.client.x},${request.client.y}`}
      ref={opened}
      popover='auto' // [!note A press outside the menu or Escape closes it, with no code of yours.]
      onToggle={event => {
        if (event.newState === 'closed') close();
      }}
      role='menu'
      aria-label='The selection'
      className='m-0 flex flex-col rounded-md border bg-white p-1 shadow-md dark:bg-neutral-900'
      style={{
        position: 'fixed',
        inset: 'auto',
        left: request.client.x,
        top: request.client.y,
      }}
    >
      {/* [!mark items:24] [!note Each row is a command, off when it would change nothing.] */}
      <button
        type='button'
        role='menuitem'
        disabled={!duplicate.enabled}
        onClick={() => run(duplicate)}
      >
        {duplicate.label}
      </button>
      <button
        type='button'
        role='menuitem'
        disabled={!remove.enabled}
        onClick={() => run(remove)}
      >
        {remove.label}
      </button>
      <button
        type='button'
        role='menuitem'
        disabled={!tidy.enabled}
        onClick={() => run(tidy)}
      >
        {tidy.label}
      </button>
    </div>
  );
}
