import { describe, expect, it } from 'vitest';
import { fromPlantUML } from '../plantuml';
import { fromMermaid } from '.';

/* The last warning of a long list counts the rest, as a number a host can
   say in its own words as well as in the sentence. */

describe('a warning list cut short', () => {
  it('counts what it leaves out, for Mermaid', () => {
    const lines = Array.from(
      { length: 260 },
      (_, i) => `  A${i} --> B${i}\n  click A${i} call cb()`
    );
    const out = fromMermaid(`flowchart LR\n${lines.join('\n')}`);
    const last = out.warnings.at(-1);
    expect(last?.code).toBe('too-many-warnings');
    expect(last?.count).toBeGreaterThan(0);
    expect(last?.message).toContain(`${last?.count} more`);
  });

  it('counts what it leaves out, for PlantUML', () => {
    const lines = Array.from({ length: 260 }, () => '@@ not a statement');
    const out = fromPlantUML(`@startuml\n${lines.join('\n')}\n@enduml`);
    const last = out.warnings.at(-1);
    expect(last?.code).toBe('too-many-warnings');
    expect(last?.count).toBeGreaterThan(0);
    expect(last?.message).toContain(`${last?.count} more`);
  });
});
