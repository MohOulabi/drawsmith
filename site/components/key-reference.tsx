'use client';

import { bindingName, keyGroups, keysOn, whatItDoes } from '~/lib/key-jobs';
import { refId } from '~/lib/reference/words';

/** The default key bindings, by job, made from `DEFAULT_BINDINGS` as the
 *  package exports it. */
export function KeyReference() {
  return (
    <>
      {keyGroups().map(({ job, rows }) => {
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
