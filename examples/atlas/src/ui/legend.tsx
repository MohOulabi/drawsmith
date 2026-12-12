import { weightOf } from '../map/document';

function Line({
  width,
  tone,
  flow,
}: {
  width: number;
  tone?: 'warn' | 'down';
  flow?: boolean;
}) {
  return (
    <svg className='key-line' width='40' height='12' aria-hidden='true'>
      <path
        d='M2 6H38'
        data-tone={tone}
        className={flow ? 'is-flowing' : undefined}
        style={{ strokeWidth: width }}
      />
    </svg>
  );
}

function Spine({ blocks }: { blocks: number }) {
  const gap = blocks === 1 ? 0 : blocks > 3 ? 1.6 : 2;
  const each = (14 - gap * (blocks - 1)) / blocks;
  return (
    <svg className='key-spine' width='22' height='18' aria-hidden='true'>
      <rect x='0.5' y='0.5' width='21' height='17' rx='3' />
      {Array.from({ length: blocks }, (_, i) => (
        <rect
          // biome-ignore lint/suspicious/noArrayIndexKey: fixed drawing
          key={i}
          className='spine-block'
          x='3'
          y={2 + i * (each + gap)}
          width='2'
          height={each}
        />
      ))}
    </svg>
  );
}

/** What the marks on the map mean. */
export function Legend() {
  return (
    <dl className='legend'>
      <div>
        <dt>
          <Line width={weightOf(10)} />
          <Line width={weightOf(5000)} />
        </dt>
        <dd>Traffic: 10 to 5,000 requests a second</dd>
      </div>
      <div>
        <dt>
          <Line width={weightOf(3000)} flow />
        </dt>
        <dd>The eight busiest calls, flowing</dd>
      </div>
      <div>
        <dt>
          <Line width={1.6} tone='warn' />
        </dt>
        <dd>Calls into something slow</dd>
      </div>
      <div>
        <dt>
          <Line width={1.6} tone='down' />
        </dt>
        <dd>Calls into something failing</dd>
      </div>
      <div className='legend-states'>
        <dt>
          <span className='status-dot' data-status='ok' />
          <span className='status-dot' data-status='degraded' />
          <span className='status-dot' data-status='down' />
        </dt>
        <dd>Healthy, degraded, down</dd>
      </div>
      <div>
        <dt className='legend-spines'>
          <Spine blocks={1} />
          <Spine blocks={3} />
          <Spine blocks={6} />
        </dt>
        <dd>Service, store, queue</dd>
      </div>
    </dl>
  );
}
