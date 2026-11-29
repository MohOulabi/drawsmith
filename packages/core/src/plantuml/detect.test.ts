import { describe, expect, it } from 'vitest';

import { fromPlantUML } from './from-plantuml';
import { uml } from './test-helpers';

/** The type an @startuml body is read as. */
function typeOf(body: string): string {
  const r = fromPlantUML(uml(body));
  return r.status === 'empty' ? 'empty' : r.type;
}

describe('telling @startuml types apart', () => {
  it.each([
    ['A -> B : hi', 'sequence'],
    ['actor User\ndatabase Db\nUser -> Db : query (with params)', 'sequence'],
    [
      'participant A\ngroup Retry [three times]\nA -> A : again\nend',
      'sequence',
    ],
    ['class A\nA --> B', 'class'],
    ['interface Shape\nShape <|.. Circle', 'class'],
    ['A <|-- B', 'class'],
    ['start\n:Do it;\nstop', 'activity'],
    ['|Lane|\n:Step;', 'activity'],
    ['[*] --> Idle', 'state'],
    ['state Idle', 'state'],
    ['entity User {\n  *id : int\n}', 'er'],
    ['A ||--o{ B', 'er'],
    ['[Web] --> [Api]', 'component'],
    ['component Api\ninterface Rest\nApi - Rest', 'component'],
    [
      'node Server\nartifact app.jar\ncloud Cdn\n[app] --> Server',
      'deployment',
    ],
    ['actor User\nUser --> (Log in)', 'usecase'],
    [':Clerk: --> (Print)\nUser <|-- Admin', 'usecase'],
    ['robust "Web" as W\n@0\nW is Idle', 'timing'],
    ['object Order', 'object'],
  ])('%j is read as %s', (body, type) => {
    expect(typeOf(body)).toBe(type);
  });
});
