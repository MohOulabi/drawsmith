import { afterEach, describe, expect, it, vi } from 'vitest';
import { readText } from '../schema/test-files';
import { fromPlantUML } from './from-plantuml';
import { loadPlantUML } from './load';
import { CORPUS, plantumlEntries } from './test-helpers';

/* `loadPlantUML` gives exactly what `fromPlantUML` gives, loading the
   reader for a type when a diagram of it is found; a reader that cannot be
   loaded ends in a plain failure, and is tried again next time. */

const FILES = plantumlEntries().map(
  e => [e.path, readText(`${CORPUS}/${e.path}`)] as const
);

describe('loadPlantUML', () => {
  afterEach(() => {
    vi.doUnmock('./read/sequence');
    vi.resetModules();
  });

  it.each(FILES)(
    '%s reads as fromPlantUML does, whole and at every line',
    async (_, text) => {
      const failures: number[] = [];
      for (let k = text.indexOf('\n'); k >= 0; k = text.indexOf('\n', k + 1)) {
        const prefix = text.slice(0, k);
        if (
          JSON.stringify(await loadPlantUML(prefix)) !==
          JSON.stringify(fromPlantUML(prefix))
        )
          failures.push(k);
      }
      expect(JSON.stringify(await loadPlantUML(text))).toBe(
        JSON.stringify(fromPlantUML(text))
      );
      expect(failures.slice(0, 5)).toEqual([]);
    }
  );

  it.each([
    ['no text', ''],
    ['prose', 'Here is what I would do.\n'],
    ['a type not read', '@startgantt\n[A] lasts 2 days\n@endgantt\n'],
    ['text that is not a string', 42 as unknown as string],
  ])('needs no reader for %s', async (_, text) => {
    expect(await loadPlantUML(text)).toEqual(fromPlantUML(text));
  });

  it('ends in a plain failure when a reader cannot be loaded, and tries again', async () => {
    vi.resetModules();
    vi.doMock('./read/sequence', () => {
      throw new Error('offline');
    });
    const { loadPlantUML: load } = await import('./load');
    const text = '@startuml\nA -> B : hi\n@enduml\n';
    const failed = await load(text);
    expect(failed.status).toBe('empty');
    expect(failed.warnings.map(w => w.code)).toEqual(['reader-not-loaded']);
    expect(failed.warnings[0]?.message).toMatch(
      /^The reader for PlantUML sequence diagrams could not be loaded: /
    );
    // Other types are not held back by it.
    expect((await load('@startuml\nclass A\n@enduml')).status).toBe('ok');

    vi.doUnmock('./read/sequence');
    expect(await load(text)).toEqual(fromPlantUML(text));
  });
});
