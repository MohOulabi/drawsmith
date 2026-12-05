/*
 * One page for one kind, with no framework: the editor on an <svg>, the
 * picture drawn with renderSvg and everything over it with drawOverlays,
 * a tool bar made from what the kind says of itself (`describeKind`), and
 * the kind's own text beside the picture, written as the document changes
 * and read back when it is edited.
 */

import '@drawsmith/core/theme.css';
import '@drawsmith/core/fonts.css';
import {
  type DiagramDoc,
  type Kind,
  readKindText,
  writeKindText,
} from '@drawsmith/core';
import {
  createDiagramStore,
  kindUnitOf,
  runCommand,
} from '@drawsmith/core/edit';
import { describeKind } from '@drawsmith/core/kind-kit';
import { renderSvg, type Scene } from '@drawsmith/core/svg';
import { createEditor } from '@drawsmith/dom/edit';
import { defaultLooks } from '@drawsmith/dom/looks';
import { drawOverlays } from '@drawsmith/dom/overlay';

const SVG = 'http://www.w3.org/2000/svg';

export interface KindPage {
  /** The kind the page edits. */
  readonly kind: Kind;
  /** The kind's text the page opens with. */
  readonly sample: string;
}

/** Makes the page in `#app`. */
export function openKindPage({ kind, sample }: KindPage): void {
  const kinds = [kind];
  const first = readKindText(sample, kinds);
  const store = createDiagramStore({
    kinds,
    ...(first ? { doc: first.doc } : {}),
  });
  const about = describeKind(kind);

  const bar = document.querySelector('#tools') as HTMLElement;
  const svg = document.querySelector('#editor') as SVGSVGElement;
  const text = document.querySelector('#text') as HTMLTextAreaElement;
  const said = document.querySelector('#said') as HTMLElement;
  const help = document.querySelector('#help') as HTMLElement;

  // The kind brings the shapes its things are drawn with.
  const session = createEditor(svg, { store, kinds });
  svg.setAttribute('tabindex', '0');

  // One group takes the view, so pan and zoom never draw anything again.
  const stage = document.createElementNS(SVG, 'g');
  const picture = document.createElementNS(SVG, 'g');
  const over = document.createElementNS(SVG, 'g');
  stage.append(picture, over);
  svg.append(stage);
  session.viewport.subscribe(view =>
    stage.setAttribute(
      'transform',
      `translate(${view.x} ${view.y}) scale(${view.zoom})`
    )
  );
  drawOverlays(session, over, defaultLooks);

  /** Runs one of the kind's commands on the selection. */
  const run = (command: string, args?: unknown) => {
    const name = about.commands.find(c => c.name === command)?.runAs;
    if (name === undefined) return;
    runCommand(store, undefined, name, args ?? {});
    svg.focus();
  };

  // The tool bar: a button per menu row, a switch per panel field, and
  // undo and redo. Each is enabled only while it can apply.
  const button = (word: string, act: () => void) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = word;
    b.addEventListener('click', act);
    bar.append(b);
    return b;
  };
  // A row that does one of the editor's own actions has no command to
  // run here, and is left out.
  const rows = (kind.menu ?? []).flatMap((row, i) => {
    const command = row.command;
    if (command === undefined) return [];
    const word = about.menu[i]?.word ?? command;
    return [{ row, el: button(word, () => run(command, row.args)) }];
  });
  const fields = (kind.panel ?? []).map((row, i) => {
    const label = document.createElement('label');
    const box = document.createElement('input');
    box.type = 'checkbox';
    box.dataset.field = row.field;
    label.append(box, ` ${about.panel[i]?.word ?? row.field}`);
    box.addEventListener('change', () =>
      run(row.command, { value: box.checked })
    );
    bar.append(label);
    return { row, box };
  });
  const undo = button('Undo', () => store.undo());
  const redo = button('Redo', () => store.redo());

  help.textContent = about.words.keysHelp ?? '';

  // The kind's text, written as the document changes. Text typed here is
  // read back once it reads as the kind's.
  let written = '';
  let typing = false;
  text.addEventListener('input', () => {
    const read = readKindText(text.value, kinds);
    if (!read) {
      text.setAttribute('aria-invalid', 'true');
      return;
    }
    text.removeAttribute('aria-invalid');
    typing = true;
    store.load(read.doc);
    typing = false;
  });

  let drawn: Scene | null = null;
  let lastDoc: DiagramDoc | null = null;
  const refresh = () => {
    const scene = session.getScene();
    if (scene !== drawn) {
      drawn = scene;
      picture.innerHTML = scene ? renderSvg(scene, { colors: 'page' }) : '';
      const inner = picture.firstElementChild;
      inner?.setAttribute('x', String(scene?.viewBox.x ?? 0));
      inner?.setAttribute('y', String(scene?.viewBox.y ?? 0));
    }
    const now = session.getAnnouncement();
    said.textContent = now === help.textContent ? '' : now;
    const state = store.getState();
    undo.disabled = !state.canUndo;
    redo.disabled = !state.canRedo;
    const unit = state.doc;
    const found = kindUnitOf(
      unit,
      kinds,
      state.selection,
      session.getGeometry()
    );
    const selected = found
      ? state.selection.flatMap(id => {
          const el = found.unit.node(id) ?? found.unit.edge(id);
          return el ? [el] : [];
        })
      : [];
    for (const { el } of rows) el.disabled = selected.length === 0;
    for (const { row, box } of fields) {
      const values = found ? selected.map(el => row.read(el, found.unit)) : [];
      const shown = values.length > 0 && values.every(v => v !== undefined);
      box.disabled = !shown;
      box.checked = shown && values.every(v => v === true);
      box.indeterminate =
        shown && values.some(v => v === true) && values.some(v => v !== true);
    }
    if (unit !== lastDoc && !typing) {
      lastDoc = unit;
      written = writeKindText(unit, kinds)?.text ?? '';
      if (document.activeElement !== text) text.value = written;
    }
  };
  session.subscribe(refresh);
  store.subscribe(refresh);
  refresh();

  // The browser check drives the page through these, as it does the
  // other editing pages.
  Object.assign(window, {
    editPage: {
      stores: [store],
      canvases: [{ getSession: () => session }],
      text: () => text.value,
    },
  });
}
