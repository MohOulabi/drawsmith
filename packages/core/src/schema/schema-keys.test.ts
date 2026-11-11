import { describe, expect, it } from 'vitest';

import { OBJECT_TYPES, schemaKeys } from './test-keys';

describe('schema and model types', () => {
  it.each(OBJECT_TYPES)('%s has the same keys in both', (_, keys, schema) => {
    expect(schemaKeys(schema)).toEqual(keys);
  });
});
