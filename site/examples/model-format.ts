import schema from '@drawsmith/core/schema.json';

// What a model is given to write a Drawsmith document: the JSON Schema
// the package publishes, as it is. A model that writes Mermaid needs no
// schema at all.
export function documentInstructions(): string {
  return [
    'Answer with one JSON object, a Drawsmith document.',
    'It must follow this JSON Schema:',
    JSON.stringify(schema),
  ].join('\n\n');
}
