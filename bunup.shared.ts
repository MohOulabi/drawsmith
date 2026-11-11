import { existsSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

/* bunup writes no declaration files for an entry that exports nothing, which
   leaves the exports map pointing at files that do not exist. A package calls
   this from onSuccess while its entry is still empty; delete the call once
   the package exports its first type or value. */
export function declareEmptyEntry(): void {
  for (const file of ['index.d.ts', 'index.d.cts']) {
    const path = join(process.cwd(), 'dist', file);
    if (!existsSync(path)) writeFileSync(path, 'export {};\n');
  }
}
