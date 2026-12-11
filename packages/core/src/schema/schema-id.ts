/**
 * Where the published JSON Schema lives. A placeholder: the public domain is
 * not decided yet (PLAN.md decision 14.1). Change it here and nowhere else.
 */
export const JSON_SCHEMA_BASE_URL = 'https://drawsmith.dev/schema' as const;

/** The JSON Schema's `$id` for document format version 1. */
export const JSON_SCHEMA_ID: `${typeof JSON_SCHEMA_BASE_URL}/v1/document.json` = `${JSON_SCHEMA_BASE_URL}/v1/document.json`;

/** The JSON Schema's `$id` for the op format, version 1. */
export const OPS_JSON_SCHEMA_ID: `${typeof JSON_SCHEMA_BASE_URL}/v1/ops.json` = `${JSON_SCHEMA_BASE_URL}/v1/ops.json`;

/** The JSON Schema's `$id` for a file of pages, version 1. It names the
 *  document's schema beside it, `document.json`, for each page. */
export const FILE_JSON_SCHEMA_ID: `${typeof JSON_SCHEMA_BASE_URL}/v1/file.json` = `${JSON_SCHEMA_BASE_URL}/v1/file.json`;
