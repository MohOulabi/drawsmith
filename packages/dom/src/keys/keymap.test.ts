import { commandRegistry } from '@drawsmith/core/edit';
import { describe, expect, it } from 'vitest';
import {
  type EditorAction,
  type KeyInput,
  NUDGE,
  NUDGE_FAR,
} from '../session/keymap';
import {
  addBinding,
  ariaKeys,
  bindingName,
  createKeymap,
  DEFAULT_BINDINGS,
  detectPlatform,
  findConflicts,
  formatKeys,
  type KeyBinding,
  type KeyEventFields,
  type Platform,
  parseKeys,
  rebind,
  removeBinding,
  unbindKeys,
} from '.';
import { isEditableTarget } from './chord';

const PLATFORMS: readonly Platform[] = ['apple', 'other'];

/** A key event from a chord as written, pressed on `platform` with a US
 *  layout. */
function press(
  keys: string,
  platform: Platform,
  extra: Partial<KeyEventFields> = {}
): KeyEventFields {
  const c = parseKeys(keys, platform);
  const key = c.key.length === 1 && c.shift ? c.key.toUpperCase() : c.key;
  return {
    key,
    shiftKey: c.shift,
    altKey: c.alt,
    ctrlKey: c.ctrl,
    metaKey: c.meta,
    ...extra,
  };
}

function event(
  key: string,
  mods: Partial<KeyEventFields> = {}
): KeyEventFields {
  return {
    key,
    shiftKey: false,
    altKey: false,
    ctrlKey: false,
    metaKey: false,
    ...mods,
  };
}

describe('parseKeys', () => {
  it('reads modifiers in any order and case, with Mod for the platform', () => {
    expect(parseKeys('shift+MOD+z', 'apple')).toEqual({
      key: 'z',
      ctrl: false,
      meta: true,
      alt: false,
      shift: true,
    });
    expect(parseKeys('Mod+Shift+Z', 'other')).toEqual({
      key: 'z',
      ctrl: true,
      meta: false,
      alt: false,
      shift: true,
    });
    expect(parseKeys('Cmd+Option+Escape', 'other')).toMatchObject({
      key: 'Escape',
      meta: true,
      alt: true,
    });
    expect(parseKeys('Mod++', 'other').key).toBe('+');
    expect(parseKeys('Ctrl+Space', 'other').key).toBe(' ');
  });

  it('refuses an unknown modifier or a missing key', () => {
    expect(() => parseKeys('Hyper+Z', 'other')).toThrow(/Hyper/);
    expect(() => parseKeys('Mod+', 'other')).toThrow();
    expect(() => parseKeys('', 'other')).toThrow();
  });
});

describe('every default binding', () => {
  for (const platform of PLATFORMS) {
    it(`does what it says on ${platform}`, () => {
      const keymap = createKeymap(DEFAULT_BINDINGS, { platform });
      for (const b of DEFAULT_BINDINGS) {
        if (b.platform && b.platform !== platform) continue;
        // A mind map's own key is pressed in a mind map, and a row's with
        // a row selected.
        const got = keymap({
          ...press(b.keys, platform),
          ...(b.kind ? { kind: b.kind } : {}),
          ...(b.when === 'row' ? { row: true } : {}),
        });
        if ('command' in b)
          expect(got, b.keys).toEqual({
            type: 'command',
            name: b.command,
            ...(b.args === undefined ? {} : { args: b.args }),
          });
        else expect(got, b.keys).toEqual(b.action);
      }
    });

    it(`has no chord bound twice on ${platform}`, () => {
      expect(findConflicts(DEFAULT_BINDINGS, { platform })).toEqual([]);
    });
  }

  it('takes no chord browsers keep for themselves', () => {
    for (const b of DEFAULT_BINDINGS)
      for (const platform of PLATFORMS) {
        if (b.platform && b.platform !== platform) continue;
        const c = parseKeys(b.keys, platform);
        if (c.ctrl || c.meta) expect('wtnrq', b.keys).not.toContain(c.key);
        // Cmd or Ctrl with L goes to the address bar; with Shift it is free.
        if ((c.ctrl || c.meta) && !c.shift) expect(c.key, b.keys).not.toBe('l');
        if (platform === 'apple' && c.meta && !c.shift && !c.alt)
          expect('hm', b.keys).not.toContain(c.key);
      }
  });
});

describe('bindings for a selected row', () => {
  const keymap = createKeymap(DEFAULT_BINDINGS, { platform: 'other' });
  const key = (k: string, more: Partial<KeyInput> = {}): KeyInput => ({
    key: k,
    shiftKey: false,
    altKey: false,
    ctrlKey: false,
    metaKey: false,
    ...more,
  });

  it('win over the others on their chords only while a row is selected', () => {
    expect(keymap(key('ArrowDown'))).toMatchObject({ name: 'moveBy' });
    expect(keymap(key('ArrowDown', { row: true }))).toEqual({
      type: 'selectDown',
    });
    expect(keymap(key('Delete'))).toMatchObject({ name: 'deleteElements' });
    expect(keymap(key('Delete', { row: true }))).toMatchObject({
      name: 'removeRow',
    });
    expect(keymap(key('ArrowDown', { altKey: true, row: true }))).toEqual({
      type: 'command',
      name: 'moveRow',
      args: { dir: 'after' },
    });
    // A chord no row binding takes keeps its own.
    expect(keymap(key('z', { ctrlKey: true, row: true }))).toEqual({
      type: 'undo',
    });
  });

  it('are left to a text field, and to a host that unbinds them', () => {
    expect(
      keymap({ ...key('Enter', { row: true }), editable: true })
    ).toBeNull();
    const own = createKeymap(unbindKeys(DEFAULT_BINDINGS, 'Enter'), {
      platform: 'other',
    });
    expect(own(key('Enter', { row: true }))).toBeNull();
    expect(keymap.shortcut('addRow', { cells: [] })).toBe('Enter');
    expect(keymap.shortcut('removeRow')).toBe('Delete');
  });
});

const ARROWS: Record<string, [number, number]> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};

/** The keys every editor answers, written out by hand: Delete and
 *  Backspace remove the selection, Cmd or Ctrl with Z undoes and with Shift
 *  as well redoes (Ctrl with Y too), the arrows nudge the selection (ten
 *  units with Shift), Escape cancels or clears, and Cmd or Ctrl with A
 *  selects everything. */
function basicKeys(e: KeyInput): EditorAction | null {
  const command = e.metaKey || e.ctrlKey;
  if (e.altKey) return null;
  const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;
  if (command) {
    if (key === 'z') return { type: e.shiftKey ? 'redo' : 'undo' };
    if (key === 'y' && !e.shiftKey) return { type: 'redo' };
    if (key === 'a' && !e.shiftKey) return { type: 'selectAll' };
    return null;
  }
  if (key === 'Delete' || key === 'Backspace')
    return { type: 'command', name: 'deleteElements' };
  if (key === 'Escape') return { type: 'escape' };
  const arrow = ARROWS[key];
  if (arrow) {
    const step = e.shiftKey ? NUDGE_FAR : NUDGE;
    return {
      type: 'command',
      name: 'moveBy',
      args: { by: { x: arrow[0] * step, y: arrow[1] * step }, grid: true },
    };
  }
  return null;
}

describe('the basic keys', () => {
  // Every key the hand-written keymap answers gives the same action.
  const KEYS = [
    ...'abcdefghijklmnopqrstuvwxyz0123456789[]',
    'Delete',
    'Backspace',
    'Escape',
    'Enter',
    'Tab',
    'ArrowLeft',
    'ArrowRight',
    'ArrowUp',
    'ArrowDown',
  ];
  for (const platform of PLATFORMS)
    it(`are unchanged on ${platform}`, () => {
      const keymap = createKeymap(DEFAULT_BINDINGS, { platform });
      let answered = 0;
      for (const key of KEYS)
        for (let m = 0; m < 16; m++) {
          const e: KeyInput = {
            key: key.length === 1 && m & 1 ? key.toUpperCase() : key,
            shiftKey: (m & 1) !== 0,
            altKey: (m & 2) !== 0,
            ctrlKey: (m & 4) !== 0,
            metaKey: (m & 8) !== 0,
          };
          // Cmd and Ctrl held together: not a chord anyone presses.
          if (e.ctrlKey && e.metaKey) continue;
          const before = basicKeys(e);
          if (!before) continue;
          answered++;
          expect(keymap(e), JSON.stringify(e)).toEqual(before);
        }
      expect(answered).toBe(22);
    });
});

describe('command registry', () => {
  // Commands that need something a key cannot give (an id, a place, a
  // value) or that a session action already reaches.
  const NOT_BOUND: Record<string, string> = {
    addNode: 'needs what to add and where: a tool or a palette chooses',
    setRow:
      "needs the row's text: typing in a cell on the canvas is not offered yet, and the inspector's Rows section edits it",
    addWaypoint: 'needs an edge and a point: a pointer gesture',
    moveWaypoint: 'needs an edge and a point: a pointer gesture',
    removeWaypoint: 'needs an edge and a waypoint index',
    setWaypoints: 'needs an edge and points',
    connect: 'needs two ends: a pointer gesture',
    reconnect: 'needs an edge end and a target: a pointer gesture',
    insertTemplate: 'needs a template',
    paste: 'needs elements from the clipboard, which binds its own keys',
    patch:
      'needs one id and fields: an inspector; setLocked locks the selection',
    relabel: 'needs the text: the inline text editor will start it',
    relabelGroup: 'needs the name: the element list or the text editor',
    resize: 'needs a box: a pointer gesture',
    rotate: 'needs an angle: the rotate handle',
    flip: 'needs a way to mirror: the inspector, the menu and the palette',
    resizeSelection:
      'needs a box to scale to: the handles round several selected',
    reorderElement: 'needs two ids: a drag in the element list',
    moveGroup: 'needs two ids: a drag in the element list',
    reorderByOne:
      'one place for one id: the element list; bringForward and sendBackward move the selection',
    setGroup: 'needs the group to go into: dropping on a frame chooses it',
    setBackground: 'a document setting with a value: a panel',
    setDirection: 'a document setting with a value: a panel',
    setDocIcon: 'needs a glyph: a picker',
    setGrid: 'a document setting with a value: a panel',
    setLayout: 'a document setting with a value: a panel',
    addMessage:
      'needs two lifelines and a place in time: a drag between lifelines, or Alt+C with two lifelines selected',
    moveMessage:
      'needs a place in time: a drag on the line, or Up and Down with the message selected',
    moveLane:
      'needs a place among the lanes: a drag on the lane, or Move lane earlier and later in its context menu',
    moveLifeline:
      'needs a place among the lifelines: a drag on the header, or Left and Right with the lifeline selected',
    setLabelAt:
      'needs a place along a line: dragging the label; giving it back is the inspector, the context menu and the command palette',
    styleSelection: 'needs a style: a picker',
    setBackdrop:
      'no editor has a convention for it, and every free chord near the arrange keys is a browser or system one; the context menu and the command palette offer it',
    setFrame:
      'turns a group into a frame or back, which no editor binds a key to; the inspector, the context menu and the command palette offer it',
    setStack:
      'needs a way to stack and a gap, which no editor binds a key to: the inspector offers it',
    matchSize:
      'no chord for it is common to the tools people know: the context menu and the command palette offer it',
    reverseEdge:
      'no chord for it is common to the tools people know: the context menu and the command palette offer it',
    mergeEnds:
      'no chord for it is common to the tools people know: the selection bar, the context menu and the command palette offer it',
    separateEnds:
      'no chord for it is common to the tools people know: the selection bar, the context menu and the command palette offer it',
    setGridSize: 'a document setting with a value: a panel',
    toggleGrid:
      "a view setting; the chord others use for it (Mod+') needs Shift on many layouts, so a host binds one if it wants it",
    tidy: 'straightens every node at once; no chord for it is common to the tools people know, so a palette or a menu runs it',
    tidySelection:
      'straightens the selection at once; no chord for it is common to the tools people know, so a palette or a menu runs it',
    autoLayout:
      'lays every node out afresh; no chord for it is common to the tools people know, so a palette or a menu runs it',
    autoLayoutSelection:
      'lays the selection out afresh; no chord for it is common to the tools people know, so a palette or a menu runs it',
    moveUnder:
      'needs the node to go under and a place: dragging a topic onto another',
    indent:
      'in a mind map Tab adds a child, as mind-mapping tools have it; the context menu and the command palette offer it',
    addActivation:
      'needs a lifeline and the messages it covers: a drop on a tail from the shapes',
    moveActivation:
      'needs a lifeline or a message to go to: a drag on the bar, or Up and Down with it selected',
    resizeActivation: 'needs a message for an end: a drag on an end of the bar',
    addNote:
      'needs a lifeline and a place in time: a drop beside a lifeline from the shapes',
    moveNote: 'needs a lifeline, a side or a place in time: a drag on the note',
    addFragment:
      'needs the messages it holds: a drag over them from the shapes, or the context menu with messages selected',
    setFragmentRange:
      'needs a message for an edge: a drag on the top or bottom edge',
    moveFragment: 'needs a message to start at: a drag on the fragment',
    addSection:
      'needs a message to start at: the context menu or the inspector',
    moveSection: 'needs a message to start at: a drag on the section line',
    removeSection: 'needs which section: the context menu or the inspector',
    relabelSection: 'needs the words: a double click on the section',
    spaceLifelines:
      'needs where each tail is drawn: Distribute across with lifelines selected runs it',
    alignLifelineTops: 'Align tops with lifelines selected runs it',
    setCreatedBy:
      'needs a message: a drop of the header on the arrowhead, or the inspector',
    setDestroyedBy: 'needs a message: the inspector',
    keepDrawnSpacing:
      'needs where each part is drawn and where the layout puts it: the first frame of a drag on a placed sequence diagram runs it',
    tidySequence:
      'needs the words measured as drawn: Tidy up on a sequence diagram runs it',
  };

  // The session's own actions with no key, and why.
  const ACTIONS_NOT_BOUND: Record<string, string> = {
    selectConnected:
      'no chord for it is common to the tools people know: a palette or a menu runs it',
    selectReachable:
      'no chord for it is common to the tools people know: a palette or a menu runs it',
    selectContents:
      'no chord for it is common to the tools people know: a palette or a menu runs it',
    selectNodes:
      "draw.io's Ctrl+Shift+I takes a browser's developer tools chord: the draw.io list binds it, a palette runs it",
    selectEdges:
      "draw.io's Ctrl+Shift+E is a browser chord in some: the draw.io list binds it, a palette runs it",
  };

  it('leaves the actions it lists unbound', () => {
    const named = new Set(DEFAULT_BINDINGS.map(bindingName));
    for (const name of Object.keys(ACTIONS_NOT_BOUND))
      expect(named.has(name), name).toBe(false);
  });

  it('zooms to the selection with Shift+2 on the layouts it reads', () => {
    for (const platform of ['apple', 'other'] as const) {
      const keymap = createKeymap(DEFAULT_BINDINGS, { platform });
      const fit = { type: 'fitSelection' };
      // US English gives @, German and British give ", AZERTY gives 2.
      for (const key of ['@', '"', '2'])
        expect(
          keymap(event(key, { code: 'Digit2', shiftKey: true })),
          key
        ).toEqual(fit);
      expect(keymap(event('2', { code: 'Digit2' }))).toBeNull();
      // On AZERTY the key alone is é: not a zoom.
      expect(keymap(event('é', { code: 'Digit2' }))).toBeNull();
    }
  });

  it('hands Mod+F to the host as find', () => {
    const mac = createKeymap(DEFAULT_BINDINGS, { platform: 'apple' });
    const other = createKeymap(DEFAULT_BINDINGS, { platform: 'other' });
    const find = { type: 'host', name: 'find' };
    expect(mac(event('f', { metaKey: true }))).toEqual(find);
    expect(other(event('f', { ctrlKey: true }))).toEqual(find);
    // Read by its place on a layout that is not Latin.
    expect(other(event('ب', { code: 'KeyF', ctrlKey: true }))).toEqual(find);
    expect(mac.actionShortcut('find')).toBe('Mod+F');
    expect(
      createKeymap(removeBinding(DEFAULT_BINDINGS, 'find'), {
        platform: 'apple',
      })(event('f', { metaKey: true }))
    ).toBeNull();
  });

  it('binds copying and pasting a style as Figma does', () => {
    const keymap = createKeymap(DEFAULT_BINDINGS, { platform: 'other' });
    const mac = createKeymap(DEFAULT_BINDINGS, { platform: 'apple' });
    expect(keymap(event('c', { ctrlKey: true, altKey: true }))).toEqual({
      type: 'copyStyle',
    });
    // Option composes a character on a Mac; the key is read by its place.
    expect(
      mac(event('ç', { code: 'KeyC', metaKey: true, altKey: true }))
    ).toEqual({ type: 'copyStyle' });
    expect(
      mac(event('√', { code: 'KeyV', metaKey: true, altKey: true }))
    ).toEqual({ type: 'pasteStyle' });
  });

  it('binds every command or says why not', () => {
    const bound = new Set(
      DEFAULT_BINDINGS.flatMap(b => ('command' in b ? [b.command] : []))
    );
    const registry = commandRegistry();
    for (const { name } of registry.list())
      expect(
        bound.has(name) || name in NOT_BOUND,
        `${name} is neither bound nor listed as unbound`
      ).toBe(true);
    for (const name of [...bound, ...Object.keys(NOT_BOUND)])
      expect(registry.get(name), name).toBeDefined();
    for (const name of bound) expect(NOT_BOUND[name]).toBeUndefined();
  });
});

describe('layouts', () => {
  const keymap = createKeymap(DEFAULT_BINDINGS, { platform: 'other' });
  const mac = createKeymap(DEFAULT_BINDINGS, { platform: 'apple' });

  it('reads the physical key for letters on Arabic and Russian layouts', () => {
    expect(keymap(event('ئ', { code: 'KeyZ', ctrlKey: true }))).toEqual({
      type: 'undo',
    });
    expect(keymap(event('я', { code: 'KeyZ', ctrlKey: true }))).toEqual({
      type: 'undo',
    });
    expect(
      mac(event('Я', { code: 'KeyZ', metaKey: true, shiftKey: true }))
    ).toEqual({ type: 'redo' });
    expect(keymap(event('в', { code: 'KeyD', ctrlKey: true }))).toEqual({
      type: 'command',
      name: 'duplicate',
    });
    expect(keymap(event('ي', { code: 'KeyD', ctrlKey: true }))).toEqual({
      type: 'command',
      name: 'duplicate',
    });
  });

  it('follows a Latin layout by the character, not the position', () => {
    // AZERTY: Z is where QWERTY has W.
    expect(keymap(event('z', { code: 'KeyW', ctrlKey: true }))).toEqual({
      type: 'undo',
    });
    expect(keymap(event('w', { code: 'KeyZ', ctrlKey: true }))).toBeNull();
    expect(
      keymap(event('W', { code: 'KeyZ', ctrlKey: true, shiftKey: true }))
    ).toBeNull();
  });

  it('reads the physical key when Option composes a character', () => {
    expect(mac(event('å', { code: 'KeyA', altKey: true }))).toEqual({
      type: 'command',
      name: 'align',
      args: { edge: 'left' },
    });
    expect(mac(event('Dead', { code: 'KeyD', altKey: true }))).toMatchObject({
      args: { edge: 'right' },
    });
    expect(
      mac(event('‘', { code: 'BracketRight', altKey: true, metaKey: true }))
    ).toEqual({ type: 'command', name: 'bringToFront' });
  });

  it('reads punctuation by position when Shift changes it', () => {
    expect(
      keymap(
        event('}', { code: 'BracketRight', ctrlKey: true, shiftKey: true })
      )
    ).toEqual({ type: 'command', name: 'bringToFront' });
  });
});

describe('text fields', () => {
  const keymap = createKeymap(DEFAULT_BINDINGS, { platform: 'other' });

  it('knows a text field', () => {
    expect(isEditableTarget({ tagName: 'INPUT' })).toBe(true);
    expect(isEditableTarget({ tagName: 'textarea' })).toBe(true);
    expect(isEditableTarget({ tagName: 'SELECT' })).toBe(true);
    expect(isEditableTarget({ tagName: 'DIV', isContentEditable: true })).toBe(
      true
    );
    expect(isEditableTarget({ tagName: 'svg' })).toBe(false);
    expect(isEditableTarget(null)).toBe(false);
  });

  it('leaves typing alone except Escape', () => {
    const target = { tagName: 'INPUT' };
    for (const keys of ['Mod+Z', 'Delete', 'Backspace', 'ArrowLeft', 'Mod+D'])
      expect(keymap(press(keys, 'other', { target })), keys).toBeNull();
    expect(keymap(press('Escape', 'other', { target }))).toEqual({
      type: 'escape',
    });
    expect(keymap(press('Delete', 'other', { editable: true }))).toBeNull();
    expect(
      keymap(press('Delete', 'other', { editable: false, target }))
    ).toEqual({ type: 'command', name: 'deleteElements' });
  });

  it('lets a host binding work while typing', () => {
    const custom = createKeymap(
      addBinding(DEFAULT_BINDINGS, {
        keys: 'Mod+Enter',
        command: 'custom:commit',
        when: 'always',
      }),
      { platform: 'other' }
    );
    expect(
      custom(press('Mod+Enter', 'other', { target: { tagName: 'TEXTAREA' } }))
    ).toEqual({ type: 'command', name: 'custom:commit' });
  });
});

describe('repeat', () => {
  const keymap = createKeymap(DEFAULT_BINDINGS, { platform: 'apple' });

  it('repeats held arrows only', () => {
    expect(keymap(press('Shift+ArrowUp', 'apple', { repeat: true }))).toEqual({
      type: 'command',
      name: 'moveBy',
      args: { by: { x: 0, y: -10 }, grid: true },
    });
    for (const keys of ['Mod+Z', 'Delete', 'Mod+D', 'Mod+G'])
      expect(keymap(press(keys, 'apple', { repeat: true })), keys).toBeNull();
  });

  it('never repeats the arrange keys, so each crossing of the lines is its own press', () => {
    for (const keys of ['Mod+[', 'Mod+]', 'Alt+Mod+[', 'Alt+Mod+]'])
      expect(keymap(press(keys, 'apple', { repeat: true })), keys).toBeNull();
    expect(keymap(press('Mod+[', 'apple'))).toEqual({
      type: 'command',
      name: 'sendBackward',
    });
  });

  it('still finds the binding of a repeat, so its default can be stopped', () => {
    expect(keymap.find(press('Mod+D', 'apple', { repeat: true }))).toEqual({
      keys: 'Mod+D',
      command: 'duplicate',
    });
  });

  it('repeats a binding that asks to', () => {
    const custom = createKeymap(
      rebind(DEFAULT_BINDINGS, 'undo', 'Mod+Z').map(b =>
        b.keys === 'Mod+Z' ? { ...b, repeat: true } : b
      ),
      { platform: 'apple' }
    );
    expect(custom(press('Mod+Z', 'apple', { repeat: true }))).toEqual({
      type: 'undo',
    });
  });
});

describe('changing the list', () => {
  const opts = { platform: 'other' } as const;

  it('replaces the whole list', () => {
    const keymap = createKeymap(
      [{ keys: 'U', action: { type: 'undo' } }],
      opts
    );
    expect(keymap(event('u'))).toEqual({ type: 'undo' });
    expect(keymap(press('Mod+Z', 'other'))).toBeNull();
  });

  it('adds a binding, which wins a chord it shares', () => {
    const list = addBinding(DEFAULT_BINDINGS, {
      keys: 'Mod+D',
      command: 'custom:dupe-right',
      args: { dx: 10 },
    });
    expect(createKeymap(list, opts)(press('Mod+D', 'other'))).toEqual({
      type: 'command',
      name: 'custom:dupe-right',
      args: { dx: 10 },
    });
    const [conflict] = findConflicts(list, opts);
    expect(conflict?.label).toBe('Ctrl+D');
    expect(conflict?.bindings.map(b => 'command' in b && b.command)).toEqual([
      'duplicate',
      'custom:dupe-right',
    ]);
    expect(createKeymap(list, opts).shortcut('duplicate')).toBeUndefined();
  });

  it('removes a command', () => {
    const keymap = createKeymap(removeBinding(DEFAULT_BINDINGS, 'group'), opts);
    expect(keymap(press('Mod+G', 'other'))).toBeNull();
    expect(keymap(press('Shift+Mod+G', 'other'))).toEqual({
      type: 'command',
      name: 'ungroup',
    });
  });

  it('rebinds a command, keeping its place and fields', () => {
    const list = rebind(DEFAULT_BINDINGS, 'duplicate', ['Mod+J', 'Alt+J']);
    const keymap = createKeymap(list, opts);
    expect(keymap(press('Mod+D', 'other'))).toBeNull();
    expect(keymap(press('Mod+J', 'other'))).toEqual({
      type: 'command',
      name: 'duplicate',
    });
    expect(keymap(press('Alt+J', 'other'))).toMatchObject({
      name: 'duplicate',
    });
    expect(keymap.shortcut('duplicate')).toBe('Mod+J');
    expect(list.length).toBe(DEFAULT_BINDINGS.length + 1);
  });

  it('rebinds one of several by its arguments', () => {
    const list = rebind(DEFAULT_BINDINGS, 'align', 'Alt+L', { edge: 'left' });
    const keymap = createKeymap(list, opts);
    expect(keymap.shortcut('align', { edge: 'left' })).toBe('Alt+L');
    expect(keymap.shortcut('align', { edge: 'right' })).toBe('Alt+D');
    expect(keymap(press('Alt+A', 'other'))).toBeNull();
  });

  it('refuses to rebind a name nothing is bound to', () => {
    expect(() => rebind(DEFAULT_BINDINGS, 'dupliate', 'Mod+J')).toThrow(
      /dupliate/
    );
  });

  it('turns a default off by its chord', () => {
    const list = unbindKeys(DEFAULT_BINDINGS, 'Backspace');
    const keymap = createKeymap(list, opts);
    expect(keymap(event('Backspace'))).toBeNull();
    expect(keymap(event('Delete'))).toEqual({
      type: 'command',
      name: 'deleteElements',
    });
    // `Ctrl+Y` is `Mod+Y` off Apple platforms only.
    const off = unbindKeys(DEFAULT_BINDINGS, 'Ctrl+Y', 'other');
    expect(createKeymap(off, opts)(press('Mod+Y', 'other'))).toBeNull();
    expect(
      createKeymap(off, { platform: 'apple' })(press('Mod+Y', 'apple'))
    ).toEqual({ type: 'redo' });
  });
});

describe('a command with arguments', () => {
  it('passes them and finds its shortcut by them', () => {
    const keymap = createKeymap(DEFAULT_BINDINGS, { platform: 'other' });
    expect(keymap(press('Alt+Shift+V', 'other'))).toEqual({
      type: 'command',
      name: 'distribute',
      args: { axis: 'v' },
    });
    expect(keymap.shortcut('distribute', { axis: 'v' })).toBe('Alt+Shift+V');
    expect(keymap.shortcut('distribute')).toBeUndefined();
    expect(keymap.shortcut('group', {})).toBe('Mod+G');
  });
});

describe('formatKeys and ariaKeys', () => {
  const CASES: [string, string, string, string, string][] = [
    ['Mod+Z', '⌘Z', 'Ctrl+Z', 'Meta+Z', 'Control+Z'],
    ['Shift+Mod+Z', '⇧⌘Z', 'Ctrl+Shift+Z', 'Shift+Meta+Z', 'Control+Shift+Z'],
    ['Mod+Shift+Z', '⇧⌘Z', 'Ctrl+Shift+Z', 'Shift+Meta+Z', 'Control+Shift+Z'],
    ['Alt+Mod+]', '⌥⌘]', 'Ctrl+Alt+]', 'Alt+Meta+]', 'Control+Alt+]'],
    ['Delete', '⌦', 'Del', 'Delete', 'Delete'],
    ['Backspace', '⌫', 'Backspace', 'Backspace', 'Backspace'],
    ['Escape', '⎋', 'Esc', 'Escape', 'Escape'],
    ['Shift+ArrowLeft', '⇧←', 'Shift+←', 'Shift+ArrowLeft', 'Shift+ArrowLeft'],
    [
      'Alt+Shift+ArrowUp',
      '⌥⇧↑',
      'Alt+Shift+↑',
      'Alt+Shift+ArrowUp',
      'Alt+Shift+ArrowUp',
    ],
    ['Ctrl+Space', '⌃Space', 'Ctrl+Space', 'Control+Space', 'Control+Space'],
  ];
  for (const [keys, mac, pc, macAria, pcAria] of CASES)
    it(`writes ${keys}`, () => {
      expect(formatKeys(keys, { platform: 'apple' })).toBe(mac);
      expect(formatKeys(keys, { platform: 'other' })).toBe(pc);
      expect(ariaKeys(keys, { platform: 'apple' })).toBe(macAria);
      expect(ariaKeys(keys, { platform: 'other' })).toBe(pcAria);
    });

  it('writes every default binding on both platforms', () => {
    for (const b of DEFAULT_BINDINGS)
      for (const platform of PLATFORMS) {
        expect(formatKeys(b.keys, { platform })).not.toBe('');
        expect(ariaKeys(b.keys, { platform })).toMatch(/^[\w+\][.,]+$/);
      }
  });
});

describe('detectPlatform', () => {
  it('reads the navigator it is given', () => {
    expect(detectPlatform({ platform: 'MacIntel' })).toBe('apple');
    expect(detectPlatform({ userAgentData: { platform: 'macOS' } })).toBe(
      'apple'
    );
    expect(detectPlatform({ userAgent: 'Mozilla/5.0 (iPhone; ...)' })).toBe(
      'apple'
    );
    expect(detectPlatform({ platform: 'Win32' })).toBe('other');
    expect(detectPlatform({ platform: 'Linux x86_64' })).toBe('other');
    expect(detectPlatform({})).toBe('other');
  });
});

describe('a session can take it', () => {
  it('has the key event fields the session reads', () => {
    const keymap = createKeymap(DEFAULT_BINDINGS, { platform: 'other' });
    const input: KeyInput = event('z', { ctrlKey: true });
    const result = keymap(input);
    expect(result).toEqual({ type: 'undo' });
    const b: KeyBinding | undefined = keymap.find(input);
    expect(b?.keys).toBe('Mod+Z');
  });
});

describe("a mind map's keys", () => {
  const mind = (key: string, more: Partial<KeyInput> = {}) => ({
    key,
    shiftKey: false,
    altKey: false,
    ctrlKey: false,
    metaKey: false,
    ...more,
  });
  for (const platform of PLATFORMS)
    it(`leave Tab unbound in every other diagram on ${platform}`, () => {
      const keymap = createKeymap(DEFAULT_BINDINGS, { platform });
      for (const shiftKey of [false, true]) {
        const tab = mind('Tab', { shiftKey });
        expect(keymap(tab)).toBeNull();
        expect(keymap.find(tab)).toBeUndefined();
      }
      // The keys a mind map takes keep their meaning elsewhere.
      expect(keymap(mind('Enter'))).toBeNull();
      expect(keymap(mind('ArrowLeft'))).toMatchObject({ name: 'moveBy' });
      expect(keymap(mind('ArrowUp', { altKey: true }))).toEqual({
        type: 'selectUp',
      });
    });

  it('are in force only in a mind map', () => {
    const keymap = createKeymap(DEFAULT_BINDINGS, { platform: 'apple' });
    const map = (key: string, more: Partial<KeyInput> = {}) =>
      keymap({ ...mind(key, more), kind: 'mindmap' });
    expect(map('Tab')).toEqual({ type: 'command', name: 'addChild' });
    expect(map('Enter')).toEqual({ type: 'command', name: 'addSibling' });
    expect(map('Tab', { shiftKey: true })).toEqual({
      type: 'command',
      name: 'outdent',
    });
    expect(map('ArrowUp', { altKey: true })).toEqual({
      type: 'command',
      name: 'moveSibling',
      args: { dir: 'before' },
    });
    expect(map(' ')).toEqual({ type: 'command', name: 'setCollapsed' });
    expect(map('ArrowLeft')).toEqual({ type: 'selectLeft' });
    // Everything else is as it is everywhere.
    expect(map('z', { metaKey: true })).toEqual({ type: 'undo' });
    expect(keymap.shortcut('addChild')).toBe('Tab');
    expect(findConflicts(DEFAULT_BINDINGS, { platform: 'apple' })).toEqual([]);
  });

  it('are kept apart for each model of editing a binding names', () => {
    const bindings: KeyBinding[] = [
      ...DEFAULT_BINDINGS,
      { keys: 'Tab', command: 'custom:step', kind: 'custom:flow' },
    ];
    const keymap = createKeymap(bindings, { platform: 'apple' });
    expect(keymap({ ...mind('Tab'), kind: 'custom:flow' })).toEqual({
      type: 'command',
      name: 'custom:step',
    });
    expect(keymap({ ...mind('Tab'), kind: 'mindmap' })).toEqual({
      type: 'command',
      name: 'addChild',
    });
    // A model with no bindings of its own has those for every diagram.
    expect(keymap({ ...mind('Tab'), kind: 'sequence' })).toBeNull();
    expect(
      keymap({ ...mind('z', { metaKey: true }), kind: 'custom:flow' })
    ).toEqual({ type: 'undo' });
    expect(findConflicts(bindings, { platform: 'apple' })).toEqual([]);
  });
});
