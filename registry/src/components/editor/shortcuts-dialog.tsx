'use client';

import {
  type KeyBinding,
  type KeyShortcut,
  useShortcuts,
} from '@drawsmith/react/edit';
import * as React from 'react';
import {
  ALIGN_CALLS,
  CONNECTED_CALLS,
  FLIP_CALLS,
  FRAME_CALLS,
  LAYOUT_CALLS,
  LINE_CALLS,
  type NamedCall,
  TREE_CALLS,
} from '@/components/editor/arrange';
import { useFocusBack } from '@/components/editor/focus-back';
import { type EditorLabels, useEditorLabels } from '@/components/editor/labels';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Kbd, KbdGroup } from '@/components/ui/kbd';
import { Label } from '@/components/ui/label';
import { cn } from '@/lib/utils';

/** The host action that opens the keyboard shortcuts dialog, which the
 *  shell binds to Shift with the question mark key. */
export const SHORTCUTS_ACTION = 'shortcuts';

/** The built-in commands with arguments the interface has its own name
 *  for, so Alt+A reads "Align left edges" and not "Align". */
const NAMED: readonly NamedCall[] = [
  ...ALIGN_CALLS,
  ...CONNECTED_CALLS,
  ...TREE_CALLS,
  ...FRAME_CALLS,
  ...FLIP_CALLS,
  ...LAYOUT_CALLS,
  ...LINE_CALLS,
];

const sameArgs = (a: unknown, b: unknown): boolean =>
  JSON.stringify(a ?? {}) === JSON.stringify(b ?? {});

/** The interface's own word for a binding: a named call's, or a shell
 *  action's; undefined to take the editor's. */
function wordFor(words: EditorLabels, b: KeyBinding): string | undefined {
  if ('command' in b) {
    const call = NAMED.find(
      c => c.name === b.command && sameArgs(c.args, b.args)
    );
    return call ? words[call.word] : undefined;
  }
  const a = b.action;
  const name = a.type === 'host' ? a.name : a.type;
  return Object.hasOwn(words.keyActions, name)
    ? words.keyActions[name]
    : undefined;
}

/** Text as it is matched: accents and case ignored. */
function fold(text: string): string {
  return text.normalize('NFKD').replace(/\p{M}/gu, '').toLocaleLowerCase();
}

/** One chord: its keys drawn as caps, said as words. */
function Chord({
  chord,
  words,
}: {
  chord: KeyShortcut['chords'][number];
  words: EditorLabels;
}): React.JSX.Element {
  const said = chord.caps
    .map(c =>
      Object.hasOwn(words.keyNames, c.key) ? words.keyNames[c.key] : c.key
    )
    .join(' ');
  return (
    <span data-slot='shortcut-chord' data-keys={chord.keys}>
      <KbdGroup aria-hidden='true'>
        {chord.caps.map((c, i) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: a chord's keys never move
          <Kbd key={i}>{c.label}</Kbd>
        ))}
      </KbdGroup>
      <span className='sr-only'>{said}</span>
    </span>
  );
}

/** One shortcut: its name, then every chord that does it. */
function Row({
  shortcut,
  words,
}: {
  shortcut: KeyShortcut;
  words: EditorLabels;
}): React.JSX.Element {
  return (
    <li
      data-slot='shortcut'
      data-shortcut={shortcut.name}
      data-applies={shortcut.applies ? '' : undefined}
      className={cn(
        'flex min-h-8 items-center justify-between gap-3 py-1',
        !shortcut.applies && 'text-ink-soft'
      )}
    >
      <span className='min-w-0'>
        {shortcut.label}
        {shortcut.applies ? null : (
          <span className='sr-only'>, {words.shortcutsNotHere}</span>
        )}
      </span>
      <span
        className='flex shrink-0 flex-wrap items-center justify-end gap-x-1.5 gap-y-1 text-meta text-ink-soft'
        data-slot='shortcut-chords'
      >
        {shortcut.chords.map((chord, i) => (
          <React.Fragment key={chord.keys}>
            {i > 0 ? <span>{words.shortcutsOr}</span> : null}
            <Chord chord={chord} words={words} />
          </React.Fragment>
        ))}
      </span>
    </li>
  );
}

/** The open dialog's body: the filter and the list, read only while it
 *  is open. */
function ShortcutsBody(): React.JSX.Element {
  const words = useEditorLabels();
  const id = React.useId();
  const label = React.useCallback(
    (b: KeyBinding) => wordFor(words, b),
    [words]
  );
  const all = useShortcuts(label);
  const [query, setQuery] = React.useState('');
  const typed = fold(query).trim().replace(/\s+/g, ' ');
  const parts = typed ? typed.split(' ') : [];
  // Every typed word in its name, its group or one of its chords, as
  // shown or as words.
  const shown = all.filter(s => {
    if (parts.length === 0) return true;
    const heading =
      s.group === 'kind'
        ? words.shortcutsOfKind(s.kindLabel ?? '')
        : words.shortcutGroups[s.group];
    const text = fold(
      [
        s.label,
        heading,
        ...s.chords.flatMap(c => [
          c.label,
          c.keys,
          ...c.caps.map(k => words.keyNames[k.key] ?? k.key),
        ]),
      ].join(' ')
    );
    return parts.every(p => text.includes(p));
  });
  // Each group once, in the order given, a kind's keys under its name.
  const groups: { key: string; heading: string; list: KeyShortcut[] }[] = [];
  for (const s of shown) {
    const key = s.group === 'kind' ? `kind:${s.kind}` : s.group;
    let group = groups.find(g => g.key === key);
    if (!group) {
      group = {
        key,
        heading:
          s.group === 'kind'
            ? words.shortcutsOfKind(s.kindLabel ?? '')
            : words.shortcutGroups[s.group],
        list: [],
      };
      groups.push(group);
    }
    group.list.push(s);
  }
  return (
    <>
      <div className='grid gap-1.5'>
        <Label htmlFor={`${id}-filter`}>{words.shortcutsFilter}</Label>
        <Input
          id={`${id}-filter`}
          type='search'
          data-slot='shortcuts-filter'
          autoComplete='off'
          spellCheck={false}
          placeholder={words.shortcutsFilterPlaceholder}
          value={query}
          onChange={e => setQuery(e.target.value)}
        />
      </div>
      <section
        // biome-ignore lint/a11y/noNoninteractiveTabindex: a list that scrolls takes the focus, so keys can scroll it
        tabIndex={0}
        aria-label={words.shortcuts}
        data-slot='shortcuts-list'
        className='-mx-5 max-h-[min(60vh,32rem)] overflow-y-auto px-5 outline-none focus-visible:focus-ring'
      >
        {groups.map(g => (
          <section
            key={g.key}
            data-slot='shortcut-group'
            data-group={g.key}
            aria-labelledby={`${id}-${g.key}`}
            className='border-t border-rule pt-2 pb-3 first:border-t-0 first:pt-0'
          >
            <h3
              id={`${id}-${g.key}`}
              className='mb-1 text-meta font-[650] text-ink'
            >
              {g.heading}
            </h3>
            <ul className='m-0 grid list-none p-0'>
              {g.list.map(s => (
                <Row key={s.id} shortcut={s} words={words} />
              ))}
            </ul>
          </section>
        ))}
        {groups.length === 0 ? (
          <p data-slot='shortcuts-none' className='text-ink-soft'>
            {words.shortcutsNone(query.trim())}
          </p>
        ) : null}
      </section>
      <div role='status' className='sr-only'>
        {query.trim() ? words.shortcutsFound(shown.length) : ''}
      </div>
    </>
  );
}

/** What `ShortcutsDialog` takes. */
export interface ShortcutsDialogProps {
  open: boolean;
  onOpenChange(open: boolean): void;
  /** Classes for the dialog, after its own. */
  className?: string;
}

/**
 * The keyboard shortcuts in force, in a dialog: every key the editor
 * reads, under the group it belongs to and named in the editor's words,
 * each chord drawn as key caps and said as words, and a diagram kind's
 * own keys under the kind's name while the document holds that kind. A
 * key that does nothing where the selection is now is shown faint. The
 * field filters by name, group or key. Focus stays inside until Escape
 * or the close button, and goes back to where it was.
 */
export function ShortcutsDialog({
  open,
  onOpenChange,
  className,
}: ShortcutsDialogProps): React.JSX.Element {
  const words = useEditorLabels();
  const back = useFocusBack();
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        data-dialog='shortcuts'
        closeLabel={words.close}
        onCloseAutoFocus={back}
        className={cn('max-w-xl', className)}
      >
        <DialogHeader>
          <DialogTitle>{words.shortcuts}</DialogTitle>
          <DialogDescription>{words.shortcutsDescription}</DialogDescription>
        </DialogHeader>
        {open ? <ShortcutsBody /> : null}
      </DialogContent>
    </Dialog>
  );
}
