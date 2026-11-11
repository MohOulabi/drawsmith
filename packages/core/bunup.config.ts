import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { defineConfig } from 'bunup';

import {
  buildJsonSchema,
  serializeJsonSchema,
} from './src/schema/json-schema.build';
import { buildOpsJsonSchema } from './src/schema/ops-json-schema.build';

/* Publishes the document's JSON Schema as dist/schema.json (the package's
   `./schema.json` export), generated from the zod schema with the doc
   comments of src/model/types.ts as its descriptions, and the JSON Schema
   of ops as dist/ops.schema.json (`./ops.schema.json`), described from
   src/ops/types.ts as well. */
function writeJsonSchema(): void {
  const types = readFileSync(
    join(import.meta.dir, 'src/model/types.ts'),
    'utf8'
  );
  writeFileSync(
    join(import.meta.dir, 'dist/schema.json'),
    serializeJsonSchema(buildJsonSchema(types))
  );
  const ops = readFileSync(join(import.meta.dir, 'src/ops/types.ts'), 'utf8');
  writeFileSync(
    join(import.meta.dir, 'dist/ops.schema.json'),
    serializeJsonSchema(buildOpsJsonSchema(types, ops))
  );
}

export default defineConfig({
  /* The text module is its own entry point, and so is each font face, so a
     page that uses one weight loads one table. The main entry never loads a
     table. Strict validation is its own entry point too (`./validate`), so
     the main entry never loads zod, and so is everything that changes a
     document (`./edit`). */
  entry: [
    'src/index.ts',
    'src/edit.ts',
    'src/schema/index.ts',
    'src/text/index.ts',
    'src/text/faces/400.ts',
    'src/text/faces/500.ts',
    'src/text/faces/600.ts',
    'src/text/faces/700.ts',
    'src/text/faces/400-italic.ts',
    'src/text/faces/default.ts',
  ],
  /* Entries keep their path under src/ in dist/, whatever the set of entry
     points is. Without this the layout follows their common ancestor, which
     moves when an entry is added. */
  sourceBase: './src',
  format: ['esm', 'cjs'],
  /* For browsers as well as Node. Bun's `node` target, together with bunup's
     catch-all resolver, starts every CommonJS file with an unused
     require("node:module"). */
  target: 'browser',
  onSuccess: writeJsonSchema,
});
