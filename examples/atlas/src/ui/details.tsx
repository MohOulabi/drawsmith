import { useEffect, useRef } from 'react';
import { downstreamOf, upstreamOf } from '../data/graph';
import {
  formatReading,
  INCIDENTS,
  type Reading,
  readingUnit,
} from '../data/health';
import { type Call, serviceById, teamById, ZONES } from '../data/system';
import { useReading } from '../map/live';
import { sparkPath } from '../map/spark';
import { Glyph } from './glyphs';

const STATUS_WORD = { ok: 'Healthy', degraded: 'Degraded', down: 'Down' };

function rate(rps: number): string {
  return rps >= 1000 ? `${(rps / 1000).toFixed(1)}k/s` : `${rps}/s`;
}

function Links({
  title,
  calls,
  end,
  onGo,
}: {
  title: string;
  calls: readonly Call[];
  end: 'from' | 'to';
  onGo: (id: string) => void;
}) {
  return (
    <section className='details-section'>
      <h3>
        {title} <span className='count'>{calls.length}</span>
      </h3>
      {calls.length ? (
        <ul className='dep-list'>
          {[...calls]
            .sort((a, b) => b.rps - a.rps)
            .map(call => {
              const id = call[end];
              const other = serviceById(id);
              return (
                <li key={id}>
                  <DepLink
                    id={id}
                    name={other?.name ?? id}
                    rps={call.rps}
                    onGo={onGo}
                  />
                </li>
              );
            })}
        </ul>
      ) : (
        <p className='quiet'>None.</p>
      )}
    </section>
  );
}

function DepLink({
  id,
  name,
  rps,
  onGo,
}: {
  id: string;
  name: string;
  rps: number;
  onGo: (id: string) => void;
}) {
  const reading = useReading(id);
  const status = reading?.status ?? 'ok';
  return (
    <button type='button' className='dep-link' onClick={() => onGo(id)}>
      <span className='status-dot' data-status={status} />
      <span className='dep-name'>{name}</span>
      {status !== 'ok' && <span className='sr-only'>, {status}</span>}
      <span className='dep-rate'>{rate(rps)}</span>
      <span className='sr-only'>. Go to {name} on the map.</span>
    </button>
  );
}

function Figures({ id, reading }: { id: string; reading: Reading }) {
  const service = serviceById(id);
  if (!service) return null;
  const w = 268;
  const h = 40;
  return (
    <div className='figures' data-status={reading.status}>
      <div className='figure'>
        <span className='figure-label'>{readingUnit(service)}</span>
        <span className='figure-value'>
          {formatReading(service, reading.value)}
        </span>
      </div>
      <div className='figure'>
        <span className='figure-label'>errors</span>
        <span className='figure-value'>
          {(reading.errors * 100).toFixed(2)}%
        </span>
      </div>
      <div className='figure'>
        <span className='figure-label'>usual</span>
        <span className='figure-value'>
          {formatReading(service, service.kind === 'queue' ? 120 : service.p50)}
        </span>
      </div>
      <svg
        className='figures-spark'
        viewBox={`0 0 ${w} ${h}`}
        preserveAspectRatio='none'
        role='img'
        aria-label={`The last ${reading.history.length} readings, every two seconds`}
      >
        <path d={sparkPath(reading.history, w, h - 6, 0, 3)} />
      </svg>
    </div>
  );
}

/** The panel for one service: what it is, how it is now, what it calls
 *  and what calls it (each a link that moves the map), and its recent
 *  incidents. */
export function Details({
  id,
  onGo,
  onClose,
}: {
  id: string;
  onGo: (id: string) => void;
  onClose: () => void;
}) {
  const service = serviceById(id);
  const reading = useReading(id);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    heading.current?.scrollIntoView({ block: 'nearest' });
  }, []);
  if (!service || !reading) return null;
  const team = teamById(service.team);
  const zone = ZONES.find(z => z.id === service.zone);
  const incidents = INCIDENTS[id] ?? [];
  return (
    <aside
      className='details'
      aria-labelledby='details-name'
      data-status={reading.status}
    >
      <header className='details-head'>
        <p className='eyebrow'>
          <span className='status-dot' data-status={reading.status} />
          {STATUS_WORD[reading.status]} · {service.kind}
        </p>
        <h2 id='details-name' ref={heading}>
          {service.name}
        </h2>
        <p className='mono quiet'>{service.id}</p>
        <button
          type='button'
          className='icon-button details-close'
          onClick={onClose}
          aria-label='Close the details'
          title='Close (Esc)'
        >
          <Glyph name='close' />
        </button>
      </header>

      <Figures id={id} reading={reading} />

      <dl className='facts'>
        <div>
          <dt>Owner</dt>
          <dd>{team?.name}</dd>
        </div>
        <div>
          <dt>On call</dt>
          <dd>{team?.onCall}</dd>
        </div>
        <div>
          <dt>Tier</dt>
          <dd>{service.tier}</dd>
        </div>
        <div>
          <dt>Runs on</dt>
          <dd>{service.runtime}</dd>
        </div>
        <div>
          <dt>Zone</dt>
          <dd>{zone?.name}</dd>
        </div>
      </dl>

      <Links title='Calls' calls={downstreamOf(id)} end='to' onGo={onGo} />
      <Links title='Called by' calls={upstreamOf(id)} end='from' onGo={onGo} />

      <section className='details-section'>
        <h3>
          Incidents, last 30 days{' '}
          <span className='count'>{incidents.length}</span>
        </h3>
        {incidents.length ? (
          <ol className='incidents'>
            {incidents.map(incident => (
              <li key={incident.date + incident.title}>
                <span className='sev' data-sev={incident.severity}>
                  {incident.severity}
                </span>
                <span className='incident-title'>{incident.title}</span>
                <span className='incident-meta mono'>
                  <time dateTime={incident.date}>{incident.date}</time> ·{' '}
                  {incident.minutes} min
                </span>
              </li>
            ))}
          </ol>
        ) : (
          <p className='quiet'>None. Quiet month.</p>
        )}
      </section>
    </aside>
  );
}
