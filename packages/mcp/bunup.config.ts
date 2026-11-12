import { defineConfig } from 'bunup';
import { cleanDist, declareEmptyEntry } from '../../bunup.shared';

export default defineConfig({
  entry: 'src/index.ts',
  format: ['esm', 'cjs'],
  /* bunup's own clean does not wait; see cleanDist. */
  clean: false,
  plugins: [cleanDist],
  onSuccess: declareEmptyEntry,
});
