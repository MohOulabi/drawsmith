'use client';

import { ABILITY_COMMANDS } from '@drawsmith/core/edit';
import {
  bindingName,
  commandLabel,
  DEFAULT_BINDINGS,
  DEFAULT_LABELS,
  formatKeys,
  type KeyBinding,
} from '@drawsmith/react/edit';
import { KEY_JOBS, type KeyJob } from '~/lib/reference/keys';
import { refId } from '~/lib/reference/words';

/** The job a binding does, for the group the page lists it in. */
function jobOf(binding: KeyBinding): KeyJob {
  if (binding.diagram === 'mindmap') return 'mindmap';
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

/** What a binding does, in the editor's own words. */
function whatItDoes(binding: KeyBinding): string {
  const name = bindingName(binding);
  const args =
    'args' in binding && binding.args
      ? ` (${Object.entries(binding.args as Record<string, unknown>)
          .map(([k, v]) => `${k} ${JSON.stringify(v)}`)
          .join(', ')})`
      : '';
  if ('command' in binding) return commandLabel(binding.command) + args;
  const action = binding.action;
  const actions = DEFAULT_LABELS.actions as Record<string, string | undefined>;
  if (action.type === 'host') return `The host's own action ${action.name}`;
  if (action.type === 'tool') return `Tool: ${name.replace(/^tool:/, '')}`;
  return actions[action.type] ?? name;
}

/** Keys for one platform, or a dash for a binding made for the other. */
function keysOn(binding: KeyBinding, platform: 'apple' | 'other'): string {
  if (binding.platform && binding.platform !== platform) return '';
  return formatKeys(binding.keys, { platform });
}

/** The default key bindings, by job, made from `DEFAULT_BINDINGS` as the
 *  package exports it. */
export function KeyReference() {
  return (
    <>
      {KEY_JOBS.map(job => {
        const rows = DEFAULT_BINDINGS.map((b, i) => ({ b, i })).filter(
          ({ b }) => jobOf(b) === job.id
        );
        if (!rows.length) return null;
        return (
          <section key={job.id}>
            <h2 id={refId('keys', job.id)}>{job.title}</h2>
            <p>{job.about}</p>
            <div className='table-wrap'>
              <table className='reference-table'>
                <thead>
                  <tr>
                    <th scope='col'>Mac, iPhone and iPad</th>
                    <th scope='col'>Windows, Linux and the rest</th>
                    <th scope='col'>What it does</th>
                    <th scope='col'>Binding</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map(({ b, i }) => (
                    <tr key={i} data-binding={`${b.keys} ${bindingName(b)}`}>
                      <td>
                        {keysOn(b, 'apple') ? (
                          <kbd>{keysOn(b, 'apple')}</kbd>
                        ) : (
                          'not bound'
                        )}
                      </td>
                      <td>
                        {keysOn(b, 'other') ? (
                          <kbd>{keysOn(b, 'other')}</kbd>
                        ) : (
                          'not bound'
                        )}
                      </td>
                      <td>{whatItDoes(b)}</td>
                      <td>
                        <code>{bindingName(b)}</code>
                        {b.when === 'always' ? ' · also in a text field' : ''}
                        {b.repeat ? ' · repeats when held' : ''}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        );
      })}
    </>
  );
}
