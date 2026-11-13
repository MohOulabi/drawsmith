// @vitest-environment happy-dom
import { cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import type {
  EditorSession,
  FieldEvent,
  FieldReply,
  TextField,
} from '../editor/session';
import type { Viewport } from '../editor/viewport';
import { fieldStyle, TextFieldLayer } from './text-field';

afterEach(cleanup);

const FIELD: TextField = {
  id: 'a',
  kind: 'node',
  part: 'node',
  serial: 1,
  initial: 'Orders',
  select: 'all',
  name: 'Edit label of Orders',
  x: 10,
  y: 20,
  w: 50,
  h: 20,
  pad: 2,
  align: 'center',
  fontSize: 15,
  fontWeight: 500,
  fontFamily: null,
  italic: false,
  lineHeight: 19.5,
  color: 'var(--drawsmith-ink)',
  background: null,
  outline: 1,
};

/** An editor that only records what the field tells it. */
function fakeEditor(reply: (e: FieldEvent) => FieldReply) {
  const seen: FieldEvent[] = [];
  const listeners = new Set<(v: Viewport) => void>();
  const editor = {
    field(e: FieldEvent) {
      seen.push(e);
      return reply(e);
    },
    viewport: {
      get: (): Viewport => ({ x: 5, y: 7, zoom: 2 }),
      subscribe(fn: (v: Viewport) => void) {
        listeners.add(fn);
        return () => listeners.delete(fn);
      },
    },
  } as unknown as EditorSession;
  return { editor, seen, listeners };
}

describe('TextFieldLayer', () => {
  it('builds a focused, named, auto-direction field from the record, in the view', () => {
    const { editor } = fakeEditor(() => 'pass');
    const { container } = render(
      <TextFieldLayer editor={editor} field={FIELD} />
    );
    const t = container.querySelector('textarea') as HTMLTextAreaElement;
    expect(t.getAttribute('aria-label')).toBe('Edit label of Orders');
    expect(t.getAttribute('dir')).toBe('auto');
    expect(t.value).toBe('Orders');
    expect(document.activeElement).toBe(t);
    expect(t.selectionStart).toBe(0);
    expect(t.selectionEnd).toBe(6);
    expect(t.style.left).toBe('8px');
    expect(t.style.width).toBe('54px');
    expect(t.style.textAlign).toBe('center');
    expect(t.style.lineHeight).toBe('19.5px');
    const layer = t.parentElement as HTMLElement;
    expect(layer.style.transform).toBe('translate(5px, 7px) scale(2)');
  });

  it('reports input, keys and leaving, and keeps handled keys from the page', () => {
    const { editor, seen } = fakeEditor(e =>
      e.type === 'key' && e.key === 'Enter' ? 'handled' : 'pass'
    );
    const { container } = render(
      <TextFieldLayer editor={editor} field={FIELD} />
    );
    const t = container.querySelector('textarea') as HTMLTextAreaElement;
    fireEvent.input(t, { target: { value: 'Order' } });
    expect(seen.at(-1)).toEqual({ type: 'input', value: 'Order' });
    // React listens at the root it renders into; the page above it sees
    // only what the field leaves alone.
    let bubbled = 0;
    const count = () => bubbled++;
    document.body.addEventListener('keydown', count);
    const enter = fireEvent.keyDown(t, { key: 'Enter' });
    expect(enter).toBe(false);
    expect(seen.at(-1)).toMatchObject({
      type: 'key',
      key: 'Enter',
      composing: false,
    });
    const letter = fireEvent.keyDown(t, { key: 'a' });
    expect(letter).toBe(true);
    expect(bubbled).toBe(1);
    document.body.removeEventListener('keydown', count);
    fireEvent.keyDown(t, { key: 'Enter', keyCode: 229 });
    expect(seen.at(-1)).toMatchObject({ composing: true });
    // Its clipboard is its own.
    let pasted = 0;
    const paste = () => pasted++;
    document.body.addEventListener('paste', paste);
    fireEvent.paste(t);
    expect(pasted).toBe(0);
    document.body.removeEventListener('paste', paste);
    const outside = document.createElement('button');
    document.body.append(outside);
    outside.focus();
    expect(seen.at(-1)).toEqual({ type: 'blur' });
    outside.remove();
  });

  it('puts the caret at the end of typed text, and draws nothing with no field', () => {
    const { editor } = fakeEditor(() => 'pass');
    const { container, rerender } = render(
      <TextFieldLayer
        editor={editor}
        field={{ ...FIELD, initial: 'Q', select: 'end' }}
      />
    );
    const t = container.querySelector('textarea') as HTMLTextAreaElement;
    expect(t.selectionStart).toBe(1);
    rerender(<TextFieldLayer editor={editor} field={null} />);
    expect(container.querySelector('textarea')).toBeNull();
  });

  it('styles a scaled field and a backed one from the record alone', () => {
    const s = fieldStyle({
      ...FIELD,
      background: 'var(--drawsmith-bg)',
      fontFamily: 'var(--drawsmith-font-mono)',
      italic: true,
      align: 'right',
    });
    expect(s).toMatchObject({
      background: 'var(--drawsmith-bg)',
      fontFamily: 'var(--drawsmith-font-mono)',
      fontStyle: 'italic',
      textAlign: 'right',
      outline: '1px solid var(--drawsmith-selection)',
    });
  });
});
