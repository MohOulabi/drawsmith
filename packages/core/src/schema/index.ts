/* The `@drawsmith/core/validate` entry point: strict validation, kept out of
   the main entry so a page that only reads documents does not load zod.
   The public face of the schema. The zod schemas themselves stay internal
   (other modules in core import them from './schemas'), so the package's API
   does not tie hosts to zod's types. */
export type { Issue, IssueCode } from './issues';
export { ISSUE_CODES, MAX_ISSUES } from './issues';
export {
  FILE_JSON_SCHEMA_ID,
  JSON_SCHEMA_BASE_URL,
  JSON_SCHEMA_ID,
} from './schema-id';
export type { ValidateResult } from './validate';
export { validateDoc } from './validate';
export type { ValidateFileResult } from './validate-file';
export { validateFile } from './validate-file';
