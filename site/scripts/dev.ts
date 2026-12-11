// The site's development server on port 3147, with the gallery's whole
// apps behind it (`app-servers.ts`), so the wall shows in its frame as it
// does on the built site. Everything it started stops when it is stopped.
//
//   bun run dev                       (from site/)

import { join } from 'node:path';
import { startAppServers } from './app-servers.ts';

const HERE = join(import.meta.dir, '..');

const apps = await startAppServers();
const next = Bun.spawn(
  [join(HERE, 'node_modules/.bin/next'), 'dev', '-p', '3147'],
  { cwd: HERE, stdout: 'inherit', stderr: 'inherit', stdin: 'inherit' }
);
const stop = () => next.kill();
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
const code = await next.exited;
await apps.stop();
process.exit(code);
