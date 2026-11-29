// The text field the session asks for while an element's text is edited:
// a textarea built from the overlay's `TextField` record, in a layer over
// the drawing that the view's pan and zoom transform like the drawing, so
// the text lies where the label is drawn. Every decision (what a key does,
// where the field sits, what its text looks like) is the session's; this
// only builds the element, focuses it and reports what happens in it.

import type { Viewport } from '@drawsmith/dom';
import type { EditorSession, FieldEvent, TextField } from '@drawsmith/dom/edit';
import { SCENE_STYLE } from '@drawsmith/react';
import {
  type CSSProperties,
  type ReactElement,
  useLayoutEffect,
  useRef,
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

function Field(props: {
  editor: EditorSession;
  field: TextField;
}): ReactElement {
  const { editor, field } = props;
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

  // An on-screen keyboard opening, or the page scrolled under it.
  useLayoutEffect(() => {
    const vv = ref.current?.ownerDocument.defaultView?.visualViewport;
    if (!vv) return;
    const fit = (): void => {
      if (ref.current) keepInView(editor, ref.current);
    };
    vv.addEventListener('resize', fit);
    vv.addEventListener('scroll', fit);
    return () => {
      vv.removeEventListener('resize', fit);
      vv.removeEventListener('scroll', fit);
    };
  }, [editor]);

  const send = (event: FieldEvent) => editor.field(event);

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
      onKeyDown={e => {
        const n = e.nativeEvent;
        const reply = send({
          type: 'key',
          key: e.key,
          shift: e.shiftKey,
          alt: e.altKey,
          mod: e.metaKey || e.ctrlKey,
          composing: n.isComposing || n.keyCode === 229,
        });
        if (reply === 'pass') return;
        e.preventDefault();
        e.stopPropagation();
        // Through the editing commands, so the field's own undo keeps it.
        if (reply === 'newline')
          document.execCommand('insertText', false, '\n');
      }}
      onBlur={e => {
        // The window losing focus leaves the field focused within the
        // page: that is not the person leaving the field.
        if (document.activeElement === e.currentTarget) return;
        send({ type: 'blur' });
      }}
      // The field's clipboard is the browser's own, plain text; it is not
      // the diagram's.
      onCopy={e => e.stopPropagation()}
      onCut={e => e.stopPropagation()}
      onPaste={e => e.stopPropagation()}
    />
  );
}

/**
 * The layer the text field is drawn in, over the canvas's `<svg>`. It
 * follows the view as the drawing does, without rendering.
 */
export function TextFieldLayer(props: {
  editor: EditorSession | null;
  field: TextField | null;
}): ReactElement | null {
  const { editor, field } = props;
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
    <div ref={layer} className='drawsmith-text-layer' style={LAYER}>
      <Field key={field.serial} editor={editor} field={field} />
    </div>
  );
}
