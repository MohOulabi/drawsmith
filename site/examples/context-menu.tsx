'use client';

import {
  Canvas,
  EditorRoot,
  useCommand,
  useContextMenu,
} from '@drawsmith/react/edit';
import { useEffect, useRef } from 'react';
import doc from './checkout.drawsmith.json';

// A menu of your own where the canvas asks for one: a right click, a long
// press, the ContextMenu key or Shift+F10. While this listens, the
// browser's own menu stays shut over the canvas.
function Menu() {
  const { request, close } = useContextMenu();
  const duplicate = useCommand('duplicate');
  const remove = useCommand('deleteElements');
  const menu = useRef<HTMLDivElement>(null);
  const first = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (request) first.current?.focus();
  }, [request]);
  // The canvas closes the menu when it is pressed. Everything else is the
  // page's: a press anywhere outside the menu closes it, and so does a
  // scroll, since the menu is placed on the screen and would be left behind.
  useEffect(() => {
    if (!request) return;
    const outside = (event: PointerEvent) => {
      if (!menu.current?.contains(event.target as Node)) close();
    };
    document.addEventListener('pointerdown', outside, true);
    window.addEventListener('scroll', close, true);
    window.addEventListener('resize', close);
    return () => {
      document.removeEventListener('pointerdown', outside, true);
      window.removeEventListener('scroll', close, true);
      window.removeEventListener('resize', close);
    };
  }, [request, close]);
  if (!request) return null;
  const run = (go: () => void) => {
    go();
    close();
  };
  return (
    <div
      ref={menu}
      role='menu'
      aria-label='The selection'
      className='example-menu'
      style={{
        position: 'fixed',
        left: request.client.x,
        top: request.client.y,
      }}
      onKeyDown={event => {
        if (event.key === 'Escape') close();
      }}
    >
      <button
        ref={first}
        type='button'
        role='menuitem'
        disabled={!duplicate.enabled}
        onClick={() => run(() => duplicate.run())}
      >
        {duplicate.label}
      </button>
      <button
        type='button'
        role='menuitem'
        disabled={!remove.enabled}
        onClick={() => run(() => remove.run())}
      >
        {remove.label}
      </button>
      <button type='button' role='menuitem' onClick={close}>
        Close
      </button>
    </div>
  );
}

export function ContextMenuExample() {
  return (
    <EditorRoot defaultDoc={doc}>
      <Canvas style={{ height: 320 }} pressToPan />
      <Menu />
    </EditorRoot>
  );
}
