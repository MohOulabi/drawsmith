import { describe, expect, it } from 'vitest';

import { fromPlantUML } from './from-plantuml';
import { codes, readDoc, uml } from './test-helpers';
import { PLANTUML_WARNING_CODES } from './warnings';

describe('fromPlantUML', () => {
  it('says empty for no text, and not PlantUML for text with no @start line', () => {
    expect(fromPlantUML('')).toMatchObject({
      status: 'empty',
      reason: 'empty',
    });
    expect(fromPlantUML('  \n ')).toMatchObject({
      status: 'empty',
      reason: 'empty',
    });
    const r = fromPlantUML('Alice -> Bob : hi');
    expect(r).toMatchObject({ status: 'empty', reason: 'not-plantuml' });
    expect(codes(r)).toEqual(['no-diagram']);
  });

  it('finds the diagram inside a chat reply and says what it skipped', () => {
    const r = fromPlantUML(
      'Here it is:\n```plantuml\n@startuml\nAlice -> Bob : hi\n@enduml\n```\nDone.'
    );
    expect(r.status).toBe('ok');
    const outside = r.warnings.filter(w => w.code === 'text-outside-diagram');
    expect(outside.map(w => w.line)).toEqual([1, 6]);
  });

  it('reads to the end of the text when @enduml is missing', () => {
    const r = fromPlantUML('@startuml\nAlice -> Bob : hi\n');
    expect(r.status).toBe('ok');
    expect(codes(r)).toContain('unclosed-block');
  });

  it('names the types it does not read, once', () => {
    for (const [text, type] of [
      ['@startgantt\n[Build] lasts 5 days\n@endgantt', 'gantt'],
      ['@startjson\n{"a": 1}\n@endjson', 'json'],
      ['@startyaml\na: 1\n@endyaml', 'yaml'],
      ['@startsalt\n{ [OK] }\n@endsalt', 'salt'],
      [uml('robust "Web" as W\n@0\nW is Idle'), 'timing'],
      [uml('object user\nuser : name = "Sam"'), 'object'],
      [uml('(*) --> "First"\n"First" --> (*)'), 'activity-legacy'],
      [uml('[Design] lasts 3 days'), 'gantt'],
      ['@startditaa\n+--+\n@endditaa', 'ditaa'],
    ] as const) {
      const r = fromPlantUML(text);
      expect(r, text).toMatchObject({ status: 'unsupported', type });
      expect(codes(r).filter(c => c === 'unsupported-diagram')).toHaveLength(1);
    }
  });

  it('runs no preprocessor line and fetches nothing, with a warning for each', () => {
    const { r } = readDoc(
      uml(
        [
          '!include https://example.com/style.puml',
          '!define SERVICE participant',
          '!$name = "Bob"',
          '!theme spacelab',
          '!procedure $call($a)',
          '  $a -> Bob',
          '!endprocedure',
          'Alice -> Bob : hi',
        ].join('\n')
      )
    );
    const pre = r.warnings.filter(w => w.code === 'preprocessor');
    expect(pre.map(w => w.line)).toEqual([2, 3, 4, 5, 6]);
    expect(r.doc.edges).toHaveLength(1);
  });

  it('skips comments, line and block', () => {
    const { r } = readDoc(
      uml(
        "' a comment\n/' a block\nAlice -> Carol : not read\n'/\nAlice -> Bob : hi /' inline '/"
      )
    );
    expect(r.doc.edges.map(e => e.label)).toEqual(['hi']);
    expect(r.warnings.filter(w => w.severity === 'warning')).toEqual([]);
  });

  it('says where the document came from', () => {
    const { doc } = readDoc(uml('Alice -> Bob : hi'));
    expect(doc.notation).toEqual({ name: 'plantuml', type: 'sequence' });
  });

  it('gives every warning a known code and a line', () => {
    const r = fromPlantUML(
      uml(
        'skinparam monochrome true\n<style>\nroot { }\n</style>\nnonsense here\nA -> B'
      )
    );
    for (const w of r.warnings) {
      expect(PLANTUML_WARNING_CODES).toContain(w.code);
      expect(w.line).toBeGreaterThan(0);
    }
    expect(codes(r)).toContain('invalid-line');
    expect(r.warnings.find(w => w.code === 'invalid-line')?.line).toBe(6);
  });

  it('reads the background from skinparam', () => {
    const { doc } = readDoc(uml('skinparam backgroundColor #FDF6E3\nA -> B'));
    expect(doc.background).toBe('#fdf6e3');
  });
});
