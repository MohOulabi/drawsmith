#!/usr/bin/env node
/* The `drawsmith` command. Sets the exit code rather than calling
   process.exit, so everything written to the streams is flushed first. */

import { run } from './index';

run(process.argv.slice(2)).then(code => {
  process.exitCode = code;
});
