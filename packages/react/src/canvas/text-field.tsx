// The text field the session asks for while an element's text is edited:
// a textarea built from the overlay's `TextField` record for a label in
// one look, and an element edited as plain text that draws each run in
// its look for a label in several, in a layer over
// the drawing that the view's pan and zoom transform like the drawing, so
// the text lies where the label is drawn. Every decision (what a key does,
// where the field sits, what its text looks like) is the session's; this
// only builds the element, focuses it and reports what happens in it.

import { isUsableLink, type TextRun } from '@drawsmith/core';
import type { Viewport } from '@drawsmith/dom';
import {
  DEFAULT_LABELS,
  type EditorSession,
  type FieldEvent,
  type FieldReply,
  type FieldRun,
  type Labels,
  type TextField,
} from '@drawsmith/dom/edit';
import { SCENE_STYLE } from '@drawsmith/react';
import {
  type CSSProperties,
  type ClipboardEvent as ReactClipboardEvent,
  type ReactElement,
  type KeyboardEvent as ReactKeyboardEvent,
  type RefObject,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';

const LAYER: CSSProperties = {
  position: 'absolute',
  left: 0,
  top: 0,
  width: 0,
  height: 0,
  transformOrigin: '0 0',
  pointerEvents: 'none',
  // A finger in the field places the caret; it never zooms or scrolls
  // the page.
  touchAction: 'none',
};

/** Room kept between the field and the edge of what is seen, in
 *  pixels. */
const KEEP_CLEAR = 16;

/** Pans the canvas so the field stays in what the page shows when an
 *  on-screen keyboard covers part of it. */
function keepInView(editor: EditorSession, field: HTMLElement): void {
  const vv = field.ownerDocument.defaultView?.visualViewport;
  if (!vv) return;
  const r = field.getBoundingClientRect();
  const top = vv.offsetTop + KEEP_CLEAR;
  const bottom = vv.offsetTop + vv.height - KEEP_CLEAR;
  if (r.bottom > bottom)
    editor.viewport.panBy(0, Math.max(bottom - r.bottom, top - r.top));
  else if (r.top < top) editor.viewport.panBy(0, top - r.top);
}

function transformOf(v: Viewport): string {
  return `translate(${v.x}px, ${v.y}px) scale(${v.zoom})`;
}

/** The style of the textarea for a field, in canvas units. */
export function fieldStyle(field: TextField): CSSProperties {
  return {
    // The page's own rules for text fields (a minimum height, a radius)
    // do not reach it; everything it needs is set here.
    all: 'revert',
    position: 'absolute',
    left: field.x - field.pad,
    top: field.y,
    width: field.w + 2 * field.pad,
    height: field.h,
    boxSizing: 'border-box',
    margin: 0,
    padding: `0 ${field.pad}px`,
    border: 0,
    outline: `${field.outline}px solid var(--drawsmith-selection)`,
    background: field.background ?? 'transparent',
    color: field.color,
    caretColor: field.color,
    fontFamily: field.fontFamily ?? SCENE_STYLE.fontFamily,
    fontFeatureSettings: SCENE_STYLE.fontFeatureSettings,
    fontSize: field.fontSize,
    fontWeight: field.fontWeight,
    fontStyle: field.italic ? 'italic' : 'normal',
    lineHeight: `${field.lineHeight}px`,
    textAlign: field.align,
    whiteSpace: 'pre-wrap',
    overflowWrap: 'break-word',
    overflow: 'hidden',
    resize: 'none',
    pointerEvents: 'auto',
    // Over a turned node's label: turned with the node about the middle of
    // its box, given from the field's own corner.
    ...(field.angle && field.origin
      ? {
          rotate: `${field.angle}deg`,
          transformOrigin: `${field.origin.x - (field.x - field.pad)}px ${field.origin.y - field.y}px`,
        }
      : {}),
  };
}

/** What a field tells the session, and what it hears back. */
type Send = (event: FieldEvent) => FieldReply;

/** Whether focus going to `next` stays with the field: into the field's
 *  own layer (its link field), or into a part of the page that says it
 *  works on the open field (a formatting bar). */
function keepsField(field: HTMLElement, next: EventTarget | null): boolean {
  if (!(next instanceof Element)) return false;
  const layer = field.closest('.drawsmith-text-layer');
  return (
    layer?.contains(next) === true ||
    next.closest('[data-drawsmith-keeps-field]') !== null
  );
}

/** A key in the field, as the session hears it. */
function keyEvent(e: ReactKeyboardEvent): FieldEvent {
  const n = e.nativeEvent;
  return {
    type: 'key',
    key: e.key,
    shift: e.shiftKey,
    alt: e.altKey,
    mod: e.metaKey || e.ctrlKey,
    composing: n.isComposing || n.keyCode === 229,
  };
}

/** The pasted text and HTML, as the session hears them. */
function pasteEvent(e: ReactClipboardEvent): FieldEvent {
  const data = e.clipboardData;
  const html = data?.getData('text/html') ?? '';
  return {
    type: 'paste',
    text: data?.getData('text/plain') ?? '',
    ...(html ? { html } : {}),
  };
}

/** The textarea of a label in one look. */
function PlainField(props: {
  field: TextField;
  send: Send;
  onLink: () => void;
}): ReactElement {
  const { field, send, onLink } = props;
  const ref = useRef<HTMLTextAreaElement>(null);

  // Focus and the first selection, once for each field.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.focus({ preventScroll: true });
    if (field.select === 'all') el.select();
    else el.setSelectionRange(el.value.length, el.value.length);
    // Only a new field is focused; the same one moving keeps its caret.
  }, [field.select]);

  // The field is as tall as its lines, but the browser may have scrolled
  // it to the caret while it was still the height of fewer lines.
  useLayoutEffect(() => {
    if (ref.current) ref.current.scrollTop = 0;
  });

  return (
    <textarea
      ref={ref}
      className='drawsmith-text-field'
      aria-label={field.name}
      dir='auto'
      spellCheck={false}
      defaultValue={field.initial}
      style={fieldStyle(field)}
      onInput={e => send({ type: 'input', value: e.currentTarget.value })}
      onSelect={e =>
        send({
          type: 'select',
          from: e.currentTarget.selectionStart,
          to: e.currentTarget.selectionEnd,
        })
      }
      onKeyDown={e => {
        const reply = send(keyEvent(e));
        if (reply === 'pass') return;
        e.preventDefault();
        e.stopPropagation();
        // Through the editing commands, so the field's own undo keeps it.
        if (reply === 'newline')
          document.execCommand('insertText', false, '\n');
        else if (reply === 'link') onLink();
      }}
      onBlur={e => {
        // The window losing focus leaves the field focused within the
        // page: that is not the person leaving the field.
        if (document.activeElement === e.currentTarget) return;
        if (keepsField(e.currentTarget, e.relatedTarget)) return;
        send({ type: 'blur' });
      }}
      // The field's clipboard is the browser's own; it is not the
      // diagram's. Pasted looks are placed by the session, which then
      // shows them in a field that draws them.
      onCopy={e => e.stopPropagation()}
      onCut={e => e.stopPropagation()}
      onPaste={e => {
        e.stopPropagation();
        if (send(pasteEvent(e)) === 'handled') e.preventDefault();
      }}
    />
  );
}

/** The style of the field that shows looks. `all: revert` takes away
 *  what makes an element editable in WebKit, which applies
 *  `contenteditable` as a style: it is given back here. */
function richStyle(field: TextField): CSSProperties {
  return {
    ...fieldStyle(field),
    WebkitUserModify: 'read-write-plaintext-only',
  } as CSSProperties;
}

/** Marks the line break drawn only so that a last empty line shows. */
const END = 'data-drawsmith-end';
/** Marks a run's element where a joiner is shown at its edge. */
const JOIN = 'data-drawsmith-join';
/** Shows those joiners: drawn content, so they are never typed, read or
 *  stepped over by the caret, but shape the letter beside them. */
const JOINERS = `.drawsmith-text-field [${JOIN}=before]::before, .drawsmith-text-field [${JOIN}=both]::before, .drawsmith-text-field [${JOIN}=after]::after, .drawsmith-text-field [${JOIN}=both]::after { content: '\\200d'; }`;

/** Marks a run's element with its place in the runs it was drawn from. */
const RUN = 'data-drawsmith-run';

/** The CSS of a run's look. */
function runStyle(run: FieldRun): Partial<CSSStyleDeclaration> {
  const lines = [
    run.underline ? 'underline' : '',
    run.strikethrough ? 'line-through' : '',
  ]
    .filter(Boolean)
    .join(' ');
  return {
    ...(run.color === undefined ? {} : { color: run.color }),
    ...(run.fontFamily === undefined ? {} : { fontFamily: run.fontFamily }),
    ...(run.fontSize === undefined ? {} : { fontSize: `${run.fontSize}px` }),
    ...(run.fontWeight === undefined
      ? {}
      : { fontWeight: String(run.fontWeight) }),
    ...(run.italic === undefined
      ? {}
      : { fontStyle: run.italic ? 'italic' : 'normal' }),
    ...(lines
      ? { textDecorationLine: lines, textDecorationSkipInk: 'none' }
      : {}),
  };
}

/** Draws `value` in its looks into the field's element. */
function drawRuns(
  el: HTMLElement,
  value: string,
  looks: readonly FieldRun[] | null
): void {
  const doc = el.ownerDocument;
  const parts: Node[] = [];
  if (looks)
    looks.forEach((run, i) => {
      const span = doc.createElement('span');
      span.setAttribute(RUN, String(i));
      if (run.join) span.setAttribute(JOIN, run.join);
      Object.assign(span.style, runStyle(run));
      span.textContent = run.text;
      parts.push(span);
    });
  else if (value) parts.push(doc.createTextNode(value));
  // A last line that is empty has nothing to hold it open.
  if (value === '' || value.endsWith('\n')) {
    const br = doc.createElement('br');
    br.setAttribute(END, '');
    parts.push(br);
  }
  el.replaceChildren(...parts);
}

/** A stretch of the field's text as its element holds it. */
interface Piece {
  /** The text node, or the element a line break stands for. */
  node: Node;
  /** Where it starts in the field's text. */
  at: number;
  text: string;
  /** The run it was drawn in, or -1 for text the browser added outside
   *  every run. */
  run: number;
}

/** The field's text as its element holds it now: text nodes, and line
 *  breaks for `<br>` and between blocks the browser may have made. A
 *  `<br>` that ends it holds an empty last line open and is not text. */
function piecesOf(el: HTMLElement): Piece[] {
  const out: Piece[] = [];
  let at = 0;
  const add = (node: Node, text: string, run: number) => {
    out.push({ node, at, text, run });
    at += text.length;
  };
  const runOf = (node: Node): number => {
    const owner = node.parentElement?.closest(`[${RUN}]`);
    return owner && el.contains(owner) ? Number(owner.getAttribute(RUN)) : -1;
  };
  const walk = (node: Node): void => {
    for (const child of Array.from(node.childNodes)) {
      if (child.nodeType === 3) {
        const text = (child as Text).data;
        if (text) add(child, text, runOf(child));
      } else if (child instanceof HTMLElement || child.nodeType === 1) {
        const e = child as Element;
        const name = e.nodeName.toLowerCase();
        if (name === 'br') {
          if (!e.hasAttribute(END)) add(e, '\n', runOf(e));
        } else {
          const block = name === 'div' || name === 'p';
          if (block && at > 0 && !out.at(-1)?.text.endsWith('\n'))
            add(e, '\n', -1);
          walk(e);
        }
      }
    }
  };
  walk(el);
  // A last `<br>` the browser left to hold an empty line open.
  const last = out.at(-1);
  if (last && last.node.nodeName.toLowerCase() === 'br') out.pop();
  return out;
}

/** The field's text and its runs from what its element holds; each
 *  stretch in the look of the run it was drawn in, text outside every run
 *  in the element's own. */
function readField(
  el: HTMLElement,
  drawn: readonly TextRun[] | null
): { value: string; runs: TextRun[] | null } {
  const pieces = piecesOf(el);
  const value = pieces.map(p => p.text).join('');
  if (!drawn) return { value, runs: null };
  const runs: TextRun[] = pieces.map(p => {
    const from = p.run >= 0 ? drawn[p.run] : undefined;
    const { text: _, ...look } = from ?? { text: '' };
    return { ...look, text: p.text };
  });
  return {
    value,
    runs: runs.some(r => Object.keys(r).length > 1) ? runs : null,
  };
}

/** An offset of the field's text from a point in its element. */
function offsetOf(el: HTMLElement, node: Node, offset: number): number {
  const pieces = piecesOf(el);
  for (const p of pieces) {
    if (p.node === node)
      return p.at + (node.nodeType === 3 ? Math.min(offset, p.text.length) : 0);
  }
  // A point between children: the text before that child.
  const range = el.ownerDocument.createRange();
  range.setStart(el, 0);
  try {
    range.setEnd(node, offset);
  } catch {
    return 0;
  }
  let n = 0;
  for (const p of pieces)
    if (range.isPointInRange(p.node, 0) && p.node !== node)
      n = p.at + p.text.length;
  return n;
}

/** A point in the field's element from an offset of its text. */
function pointOf(el: HTMLElement, at: number): { node: Node; offset: number } {
  const pieces = piecesOf(el);
  for (const p of pieces) {
    if (at > p.at + p.text.length) continue;
    if (p.node.nodeType === 3) return { node: p.node, offset: at - p.at };
    // Before or after a line break.
    const parent = p.node.parentNode as Node;
    const index = Array.prototype.indexOf.call(parent.childNodes, p.node);
    return { node: parent, offset: at === p.at ? index : index + 1 };
  }
  return { node: el, offset: el.childNodes.length };
}

/** The selection a field's element is under, through its shadow root
 *  where it has one. */
function selectionIn(el: HTMLElement): Selection | null {
  const root = el.getRootNode() as Document & {
    getSelection?: () => Selection | null;
  };
  return root.getSelection?.() ?? el.ownerDocument.getSelection();
}

/** Selects `from` up to `to` of the field's text. */
function selectRange(el: HTMLElement, from: number, to: number): void {
  const sel = selectionIn(el);
  if (!sel) return;
  const a = pointOf(el, from);
  const b = pointOf(el, to);
  sel.setBaseAndExtent(a.node, a.offset, b.node, b.offset);
}

/** Whether a browser takes `plaintext-only`; one that does not (older
 *  Firefox) edits the element as rich text, whose formatting the field
 *  then refuses itself. */
function plainOnly(el: HTMLElement): boolean {
  el.contentEditable = 'plaintext-only';
  // An engine may keep the value and still not edit the element.
  if (el.contentEditable === 'plaintext-only' && el.isContentEditable)
    return true;
  el.contentEditable = 'true';
  return false;
}

/**
 * The field of a label in several looks: an element the browser edits as
 * plain text (`contenteditable="plaintext-only"`), holding one span per
 * run drawn in that run's look, so bold, italic, lines, colours and sizes
 * show as they are typed and the lines break where the drawn ones do. The
 * browser types, composes, corrects, moves the caret and keeps its own
 * undo; the field reads its text and runs back from its spans after each
 * input. It draws them again only when the session says it changed them
 * itself (`revision`), never while an input method composes.
 */
function RichField(props: {
  field: TextField;
  send: Send;
  onLink: () => void;
}): ReactElement {
  const { field, send, onLink } = props;
  const ref = useRef<HTMLDivElement>(null);
  const drawn = useRef<{ revision: number; runs: TextRun[] | null } | null>(
    null
  );
  const plain = useRef(true);
  // A press in the field, which places the caret itself as it focuses.
  const pressed = useRef(false);
  const fieldNow = useRef(field);
  fieldNow.current = field;

  // Drawn on first showing and whenever the session changed the text or
  // its looks itself, with the selection the session holds.
  // biome-ignore lint/correctness/useExhaustiveDependencies: drawn again only when the session says it changed the text or looks itself
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const f = fieldNow.current;
    if (drawn.current?.revision === f.revision) return;
    const first = drawn.current === null;
    if (first) plain.current = plainOnly(el);
    drawRuns(el, f.value, f.looks);
    drawn.current = { revision: f.revision, runs: f.runs };
    // Selecting inside an edited element focuses it, so while focus is
    // in a bar or a field of the host's the selection waits for focus to
    // come back (onFocus below).
    if (!first && el.ownerDocument.activeElement !== el) return;
    el.focus({ preventScroll: true });
    selectRange(el, f.selection.from, f.selection.to);
  }, [field.revision]);

  // The selection is reported as it moves; an element that is edited has
  // no `select` event of its own.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const doc = el.ownerDocument;
    const report = (): void => {
      const sel = selectionIn(el);
      if (!sel || sel.rangeCount === 0) return;
      const r = sel.getRangeAt(0);
      if (!el.contains(r.startContainer) || !el.contains(r.endContainer))
        return;
      const a = offsetOf(el, r.startContainer, r.startOffset);
      const b = offsetOf(el, r.endContainer, r.endOffset);
      const f = fieldNow.current.selection;
      if (a !== f.from || b !== f.to) send({ type: 'select', from: a, to: b });
    };
    doc.addEventListener('selectionchange', report);
    return () => doc.removeEventListener('selectionchange', report);
  }, [send]);

  return (
    // biome-ignore lint/a11y/useSemanticElements: a textarea cannot draw looks; this is one, edited as plain text
    <div
      ref={ref}
      className='drawsmith-text-field'
      contentEditable='plaintext-only'
      suppressContentEditableWarning
      tabIndex={0}
      role='textbox'
      aria-multiline='true'
      aria-label={field.name}
      dir='auto'
      spellCheck={false}
      style={richStyle(field)}
      onPointerDown={() => {
        pressed.current = true;
      }}
      onFocus={e => {
        // Focus coming back from a bar or a field of the host's, not from
        // a press in the field: the selection the session holds, which
        // the browser does not keep.
        if (pressed.current) {
          pressed.current = false;
          return;
        }
        const { from, to } = fieldNow.current.selection;
        selectRange(e.currentTarget, from, to);
      }}
      onInput={e => {
        const runs = drawn.current?.runs ?? null;
        const read = readField(e.currentTarget, runs);
        send({ type: 'input', value: read.value, runs: read.runs });
      }}
      onBeforeInput={e => {
        const n = e.nativeEvent as InputEvent;
        const type = n.inputType ?? '';
        // The Edit menu's undo and redo go where Mod+Z would.
        if (type === 'historyUndo' || type === 'historyRedo') {
          const reply = send({
            type: 'key',
            key: 'z',
            shift: type === 'historyRedo',
            alt: false,
            mod: true,
            composing: false,
          });
          if (reply === 'handled') e.preventDefault();
          return;
        }
        // An element edited as rich text takes no formatting but the
        // session's, and nothing dropped that is not plain text.
        if (
          !plain.current &&
          (type.startsWith('format') || type === 'insertFromDrop')
        )
          e.preventDefault();
      }}
      onKeyDown={e => {
        const reply = send(keyEvent(e));
        if (reply === 'pass') return;
        e.preventDefault();
        e.stopPropagation();
        if (reply === 'newline')
          document.execCommand('insertText', false, '\n');
        else if (reply === 'link') onLink();
      }}
      onBlur={e => {
        pressed.current = false;
        if (document.activeElement === e.currentTarget) return;
        if (keepsField(e.currentTarget, e.relatedTarget)) return;
        send({ type: 'blur' });
      }}
      onCopy={e => e.stopPropagation()}
      onCut={e => e.stopPropagation()}
      onPaste={e => {
        e.stopPropagation();
        if (send(pasteEvent(e)) === 'handled') {
          e.preventDefault();
          return;
        }
        if (plain.current) return;
        // Rich text editing would paste the clipboard's HTML as it is.
        e.preventDefault();
        document.execCommand(
          'insertText',
          false,
          e.clipboardData.getData('text/plain')
        );
      }}
    />
  );
}

/** The small field that asks for a link's address, under the text
 *  field. Enter sets it over the selection (an empty address takes the
 *  link away), Escape goes back to the text. */
function LinkField(props: {
  field: TextField;
  zoom: number;
  labels: Labels;
  send: Send;
  done: () => void;
}): ReactElement {
  const { field, zoom, labels, send, done } = props;
  const ref = useRef<HTMLInputElement>(null);
  const [refused, setRefused] = useState(false);
  useLayoutEffect(() => {
    ref.current?.focus({ preventScroll: true });
    ref.current?.select();
  }, []);
  const px = 1 / zoom;
  return (
    <input
      ref={ref}
      type='url'
      className='drawsmith-link-field'
      aria-label={labels.fieldLink}
      aria-invalid={refused || undefined}
      title={refused ? labels.fieldLinkRefused : undefined}
      placeholder='https://'
      spellCheck={false}
      defaultValue={field.over.style.link ?? ''}
      style={{
        all: 'revert',
        position: 'absolute',
        left: field.x - field.pad,
        top: field.y + field.h + 6 * px,
        width: Math.max(field.w + 2 * field.pad, 220 * px),
        boxSizing: 'border-box',
        margin: 0,
        padding: `${4 * px}px ${6 * px}px`,
        font: `${13 * px}px/${18 * px}px ${SCENE_STYLE.fontFamily}`,
        color: 'var(--drawsmith-ink)',
        background: 'var(--drawsmith-surface)',
        border: `${px}px solid ${refused ? 'var(--drawsmith-rose)' : 'var(--drawsmith-selection)'}`,
        borderRadius: 4 * px,
        pointerEvents: 'auto',
      }}
      onKeyDown={e => {
        e.stopPropagation();
        if (e.key === 'Escape') {
          e.preventDefault();
          done();
          return;
        }
        if (e.key !== 'Enter' || e.nativeEvent.isComposing) return;
        e.preventDefault();
        const address = e.currentTarget.value.trim();
        if (address === '') {
          send({ type: 'unstyle', keys: ['link'] });
          done();
        } else if (isUsableLink(address)) {
          send({ type: 'style', style: { link: address } });
          done();
        } else setRefused(true);
      }}
      onInput={() => setRefused(false)}
      onBlur={e => {
        if (keepsField(e.currentTarget, e.relatedTarget)) return;
        if (document.activeElement === e.currentTarget) return;
        send({ type: 'blur' });
      }}
      onCopy={e => e.stopPropagation()}
      onCut={e => e.stopPropagation()}
      onPaste={e => e.stopPropagation()}
    />
  );
}

function Field(props: {
  editor: EditorSession;
  field: TextField;
  labels: Labels;
  /** The layer it is drawn in. */
  box: RefObject<HTMLDivElement | null>;
}): ReactElement {
  const { editor, field, labels, box } = props;
  // A label in one look is typed in a textarea; one in several looks, or
  // given one while it is typed, in a field that draws them, from then on.
  const [rich, setRich] = useState(field.looks !== null);
  if (!rich && field.looks !== null) setRich(true);
  const [linking, setLinking] = useState(false);
  const send = useCallback<Send>(event => editor.field(event), [editor]);

  // An on-screen keyboard opening, or the page scrolled under it. After
  // the commit, when the layer's own ref is set.
  useEffect(() => {
    const vv = box.current?.ownerDocument.defaultView?.visualViewport;
    if (!vv) return;
    const fit = (): void => {
      const el = box.current?.querySelector<HTMLElement>(
        '.drawsmith-text-field'
      );
      if (el) keepInView(editor, el);
    };
    vv.addEventListener('resize', fit);
    vv.addEventListener('scroll', fit);
    return () => {
      vv.removeEventListener('resize', fit);
      vv.removeEventListener('scroll', fit);
    };
  }, [editor, box]);

  const back = (): void => {
    setLinking(false);
    const el = box.current?.querySelector<HTMLElement>('.drawsmith-text-field');
    if (!el) return;
    el.focus({ preventScroll: true });
    const { from, to } = field.selection;
    if (el instanceof HTMLTextAreaElement) el.setSelectionRange(from, to);
    else selectRange(el, from, to);
  };
  const props2 = { field, send, onLink: () => setLinking(true) };
  return (
    <>
      {rich ? <RichField {...props2} /> : <PlainField {...props2} />}
      {linking ? (
        <LinkField
          field={field}
          zoom={editor.viewport.get().zoom}
          labels={labels}
          send={send}
          done={back}
        />
      ) : null}
    </>
  );
}

/**
 * The layer the text field is drawn in, over the canvas's `<svg>`. It
 * follows the view as the drawing does, without rendering.
 */
export function TextFieldLayer(props: {
  editor: EditorSession | null;
  field: TextField | null;
  /** The words of its link field; the English ones when absent. */
  labels?: Labels;
  /** A class of the host's for the layer, beside the library's. */
  className?: string | undefined;
}): ReactElement | null {
  const { editor, field, labels = DEFAULT_LABELS } = props;
  const layer = useRef<HTMLDivElement>(null);
  const showing = editor !== null && field !== null;

  useLayoutEffect(() => {
    if (!editor || !showing) return;
    const apply = (v: Viewport): void => {
      if (layer.current) layer.current.style.transform = transformOf(v);
    };
    apply(editor.viewport.get());
    return editor.viewport.subscribe(apply);
  }, [editor, showing]);

  if (!editor || !field) return null;
  return (
    <div
      ref={layer}
      className={
        props.className
          ? `drawsmith-text-layer ${props.className}`
          : 'drawsmith-text-layer'
      }
      data-drawsmith-overlay='textField'
      style={LAYER}
    >
      <style>{JOINERS}</style>
      <Field
        key={field.serial}
        editor={editor}
        field={field}
        labels={labels}
        box={layer}
      />
    </div>
  );
}
