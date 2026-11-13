// Every look, found by its folder: `./<id>/look.ts` exporting `look`. A
// new look is a new folder; nothing here changes. Today's look comes
// first, then the others by id, which is the order of the keys 1, 2, 3...
import type { Look } from './types';

const FOUND = import.meta.glob<{ look: Look }>('./*/look.ts', {
  eager: true,
});

const ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

function collect(): Look[] {
  const out: Look[] = [];
  for (const [path, module] of Object.entries(FOUND)) {
    const folder = path.split('/')[1] ?? '';
    const look = module.look;
    if (!look)
      throw new Error(`${path} must export \`look\`, a Look from ../types`);
    if (look.id !== folder || !ID.test(look.id))
      throw new Error(
        `${path}: the look's id is "${look.id}"; it must be the folder's name, "${folder}", in lower case letters, digits and hyphens`
      );
    out.push(look);
  }
  return out.sort((a, b) =>
    a.id === 'today' ? -1 : b.id === 'today' ? 1 : a.id.localeCompare(b.id)
  );
}

export const LOOKS: readonly Look[] = collect();
