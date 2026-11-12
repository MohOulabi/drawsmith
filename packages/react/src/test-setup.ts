/* Set up before every test file; nothing in the package entry imports this.

   `waitFor` and the `findBy` queries give up after one second by default.
   Drawing a diagram the first time loads the engine and the font tables,
   which takes well over a second when the machine is busy, so a test would
   fail while the code under test was only slow to start. They wait up to
   fifteen seconds instead; a drawing that never arrives still fails. */
import { configure } from '@testing-library/react';

configure({ asyncUtilTimeout: 15_000 });
