import { ABILITY_COMMANDS } from '@drawsmith/core/edit';
import {
  bindingName,
  DEFAULT_BINDINGS,
  DEFAULT_LABELS,
  formatKeys,
  type KeyBinding,
  wordsOf,
} from '@drawsmith/dom/edit';
import { KEY_JOBS, type KeyJob } from './reference/keys';

/*
 * The default key bindings read for the keys page: the job each does,
 * what it does in the editor's own words and its keys on each platform.
 * The page's table and its Markdown version both read them here, from
 * `@drawsmith/dom/edit`, which `@drawsmith/react/edit` passes on.
 */

/** The job a binding does, for the group the page lists it in. */
export function jobOf(binding: KeyBinding): KeyJob {
  if (binding.kind === 'mindmap') return 'mindmap';
  if (binding.when === 'row') return 'rows';
  if ('command' in binding) {
    for (const [ability, names] of Object.entries(ABILITY_COMMANDS))
      if ((names as readonly string[]).includes(binding.command))
        return ability === 'delete' || ability === 'editText'
          ? 'change'
          : (ability as KeyJob);
    return 'arrange';
  }
  const type = binding.action.type;
  if (type === 'host') return 'host';
  if (type === 'tool') return 'tools';
  if (type === 'undo' || type === 'redo') return 'history';
  if (/^(select|extend|follow)/.test(type) && type !== 'selectAll')
    return 'walk';
  return 'session';
}

/** A command's title in the editor's words, else one made from its name,
 *  as `commandLabel` gives it. */
function commandWords(name: string): string {
  const commands = DEFAULT_LABELS.commands as Record<string, string>;
  return Object.hasOwn(commands, name)
    ? (commands[name] as string)
    : wordsOf(name);
}

/** What a binding does, in the editor's own words. */
export function whatItDoes(binding: KeyBinding): string {
  const name = bindingName(binding);
  const args =
    'args' in binding && binding.args
      ? ` (${Object.entries(binding.args as Record<string, unknown>)
          .map(([k, v]) => `${k} ${JSON.stringify(v)}`)
          .join(', ')})`
      : '';
  if ('command' in binding) return commandWords(binding.command) + args;
  const action = binding.action;
  const actions = DEFAULT_LABELS.actions as Record<string, string | undefined>;
  if (action.type === 'host') return `The host's own action ${action.name}`;
  if (action.type === 'tool') return `Tool: ${name.replace(/^tool:/, '')}`;
  return actions[action.type] ?? name;
}

/** Keys for one platform, or nothing for a binding made for the other. */
export function keysOn(
  binding: KeyBinding,
  platform: 'apple' | 'other'
): string {
  if (binding.platform && binding.platform !== platform) return '';
  return formatKeys(binding.keys, { platform });
}

/** Each job with its bindings, in the page's order, jobs with none left
 *  out. `i` is a binding's place in `DEFAULT_BINDINGS`. */
export function keyGroups(): {
  job: (typeof KEY_JOBS)[number];
  rows: { b: KeyBinding; i: number }[];
}[] {
  return KEY_JOBS.map(job => ({
    job,
    rows: DEFAULT_BINDINGS.map((b, i) => ({ b, i })).filter(
      ({ b }) => jobOf(b) === job.id
    ),
  })).filter(group => group.rows.length);
}

export { bindingName };
