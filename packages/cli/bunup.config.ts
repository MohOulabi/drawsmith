import { defineConfig } from 'bunup';
import { declareEmptyEntry } from '../../bunup.shared';

export default defineConfig({
  entry: 'src/index.ts',
  format: ['esm', 'cjs'],
  onSuccess: declareEmptyEntry,
});
