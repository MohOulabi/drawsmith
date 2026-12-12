// @vitest-environment happy-dom

import type { Viewport } from '@drawsmith/dom';
import type {
  EditorSession,
  FieldEvent,
  FieldReply,
  TextField,
} from '@drawsmith/dom/edit';
import { cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { fieldStyle, TextFieldLayer } from './text-field';

afterEach(cleanup);

const FIELD: TextField = {
  id: 'a',
  kind: 'node',
  part: 'node',
  serial: 1,
  initial: 'Orders',
  runs: null,
  value: 'Orders',
  looks: null,
  selection: { from: 0, to: 6 },
  over: { style: {}, mixed: [] },
  revision: 0,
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
    // The selection is reported as it moves, beside what is asserted here.
    const last = () => seen.filter(e => e.type !== 'select').at(-1);
    fireEvent.input(t, { target: { value: 'Order' } });
    expect(last()).toEqual({ type: 'input', value: 'Order' });
    // React listens at the root it renders into; the page above it sees
    // only what the field leaves alone.
    let bubbled = 0;
    const count = () => bubbled++;
    document.body.addEventListener('keydown', count);
    const enter = fireEvent.keyDown(t, { key: 'Enter' });
    expect(enter).toBe(false);
    expect(last()).toMatchObject({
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
      background: 'var(--drawsmith-background)',
      fontFamily: 'var(--drawsmith-font-mono)',
      italic: true,
      align: 'right',
    });
    expect(s).toMatchObject({
      background: 'var(--drawsmith-background)',
      fontFamily: 'var(--drawsmith-font-mono)',
      fontStyle: 'italic',
      textAlign: 'right',
      outline: '1px solid var(--drawsmith-selection)',
    });
  });

  it('draws a label in several looks in a field that shows them, and reads them back as typed', () => {
    const { editor, seen } = fakeEditor(() => 'pass');
    const rich: TextField = {
      ...FIELD,
      initial: 'Orders API',
      value: 'Orders API',
      runs: [{ text: 'Orders', fontWeight: 700 }, { text: ' API' }],
      looks: [
        { text: 'Orders', fontWeight: 700, color: 'var(--drawsmith-rose)' },
        { text: ' API', underline: true },
      ],
      selection: { from: 0, to: 10 },
    };
    const { container, rerender } = render(
      <TextFieldLayer editor={editor} field={rich} />
    );
    expect(container.querySelector('textarea')).toBeNull();
    const f = container.querySelector('.drawsmith-text-field') as HTMLElement;
    expect(f.getAttribute('role')).toBe('textbox');
    expect(f.getAttribute('aria-label')).toBe('Edit label of Orders');
    expect(f.getAttribute('dir')).toBe('auto');
    expect(document.activeElement).toBe(f);
    const spans = f.querySelectorAll('span');
    expect(spans).toHaveLength(2);
    expect((spans[0] as HTMLElement).style.fontWeight).toBe('700');
    expect((spans[0] as HTMLElement).style.color).toBe('var(--drawsmith-rose)');
    expect((spans[1] as HTMLElement).style.textDecorationLine).toBe(
      'underline'
    );
    // Typed into the bold run: its text grows in its look.
    ((spans[0] as HTMLElement).firstChild as Text).data = 'Orders!';
    fireEvent.input(f);
    expect(seen.filter(e => e.type === 'input').at(-1)).toEqual({
      type: 'input',
      value: 'Orders! API',
      runs: [{ text: 'Orders!', fontWeight: 700 }, { text: ' API' }],
    });
    // Typing is not drawn again; a change the session made is.
    rerender(
      <TextFieldLayer
        editor={editor}
        field={{ ...rich, value: 'Orders! API', looks: rich.looks }}
      />
    );
    expect(f.textContent).toBe('Orders! API');
    rerender(
      <TextFieldLayer
        editor={editor}
        field={{
          ...rich,
          value: 'Orders! API',
          runs: [{ text: 'Orders! API', italic: true }],
          looks: [{ text: 'Orders! API', italic: true }],
          revision: 1,
        }}
      />
    );
    expect(f.querySelectorAll('span')).toHaveLength(1);
    expect((f.querySelector('span') as HTMLElement).style.fontStyle).toBe(
      'italic'
    );
  });

  it('turns into a field that shows looks when the session gives the label one', () => {
    const { editor } = fakeEditor(() => 'pass');
    const { container, rerender } = render(
      <TextFieldLayer editor={editor} field={FIELD} />
    );
    expect(container.querySelector('textarea')).not.toBeNull();
    rerender(
      <TextFieldLayer
        editor={editor}
        field={{
          ...FIELD,
          runs: [{ text: 'Orders', fontWeight: 700 }],
          looks: [{ text: 'Orders', fontWeight: 700 }],
          revision: 1,
        }}
      />
    );
    expect(container.querySelector('textarea')).toBeNull();
    const f = container.querySelector('.drawsmith-text-field') as HTMLElement;
    expect(f.textContent).toBe('Orders');
    expect(document.activeElement).toBe(f);
  });

  it('asks for a link on the session’s word and sends what is typed there', () => {
    const { editor, seen } = fakeEditor(e =>
      e.type === 'key' && e.key === 'k' && e.mod ? 'link' : 'pass'
    );
    const { container } = render(
      <TextFieldLayer editor={editor} field={FIELD} />
    );
    const t = container.querySelector('textarea') as HTMLTextAreaElement;
    expect(fireEvent.keyDown(t, { key: 'k', metaKey: true })).toBe(false);
    const input = container.querySelector(
      '.drawsmith-link-field'
    ) as HTMLInputElement;
    expect(input.getAttribute('aria-label')).toBe('Link address');
    expect(document.activeElement).toBe(input);
    // Going into it does not end the edit.
    expect(seen.some(e => e.type === 'blur')).toBe(false);
    input.value = 'javascript:alert(1)';
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(input.getAttribute('aria-invalid')).toBe('true');
    expect(seen.some(e => e.type === 'style')).toBe(false);
    input.value = ' https://example.com ';
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(seen.at(-1)).toEqual({
      type: 'style',
      style: { link: 'https://example.com' },
    });
    expect(container.querySelector('.drawsmith-link-field')).toBeNull();
    expect(document.activeElement).toBe(t);
  });

  it('hands a paste to the session and keeps the browser from it when placed', () => {
    const { editor, seen } = fakeEditor(e =>
      e.type === 'paste' && e.html ? 'handled' : 'pass'
    );
    const { container } = render(
      <TextFieldLayer editor={editor} field={FIELD} />
    );
    const t = container.querySelector('textarea') as HTMLTextAreaElement;
    const data = (values: Record<string, string>) => ({
      clipboardData: { getData: (type: string) => values[type] ?? '' },
    });
    expect(fireEvent.paste(t, data({ 'text/plain': 'x' }))).toBe(true);
    expect(seen.at(-1)).toEqual({ type: 'paste', text: 'x' });
    expect(
      fireEvent.paste(t, data({ 'text/plain': 'x', 'text/html': '<b>x</b>' }))
    ).toBe(false);
    expect(seen.at(-1)).toEqual({
      type: 'paste',
      text: 'x',
      html: '<b>x</b>',
    });
  });
});
