import { coerceDoc } from '@drawsmith/core';
import { testKind } from '@drawsmith/core/kind-kit/test';
import { describe, expect, it } from 'vitest';
import plan from './launch-plan.json';
import { roadmap } from './roadmap';
import { stagesOf } from './roadmap-drawing';

// [!mark start:2] [!note The plan the editor opens. testKind lays it out with the kind's runNow, with no browser.]
const doc = coerceDoc(plan).doc;
const test = () => testKind(roadmap, { doc });

describe('the roadmap', () => {
  // [!mark checks:7]
  it('passes the standard checks', () => {
    expect(
      test()
        .checks()
        .every(c => c.ok)
    ).toBe(true);
  });

  // [!mark drag:15]
  it('moves a stage to another turn by a drag', () => {
    const t = test();
    const beta = t.drawn().boxes.get('beta');
    if (!beta) throw new Error('Beta has no box');
    const at = { x: beta.x + beta.w + 2, y: 10 };
    expect(t.land('stage', at, ['research'])?.word).toBe('After Beta');
    const after = t.drop('stage', at, ['research']).doc;
    expect(stagesOf(after.nodes).map(n => n.label)).toEqual([
      'Design',
      'Build',
      'Beta',
      'Research',
      'Launch',
    ]);
  });

  // [!mark key:5]
  it('adds a stage after the selected one with Enter', () => {
    const after = test().select(['design']).key('Enter').doc;
    const labels = stagesOf(after.nodes).map(n => n.label);
    expect(labels.slice(1, 3)).toEqual(['Design', 'New stage']);
  });

  // [!mark delete:6]
  it('keeps a milestone when its stage is deleted', () => {
    const after = test().select(['build']).run('deleteElements').doc;
    const demo = after.nodes.find(n => n.id === 'demo');
    expect(demo?.meta?.stage).toBe('design');
    expect(after.edges).toHaveLength(0);
  });

  // [!mark text:4]
  it('reads back what it writes', () => {
    const trip = test().roundTrip();
    expect(trip?.again).toBe(trip?.text);
  });
});
