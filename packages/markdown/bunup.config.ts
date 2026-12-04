import { defineConfig } from 'bunup';
import { cleanDist } from '../../bunup.shared';

const base = {
  entry: 'src/index.ts',
  /* bunup's own clean does not wait; see cleanDist. */
  clean: false,
};

export default defineConfig([
  { name: 'esm', ...base, format: ['esm'], plugins: [cleanDist] },
  {
    name: 'cjs',
    ...base,
    format: ['cjs'],
    /* A host that names a plugin by a string (@next/mdx) resolves it as
       `require` would, imports that file, and takes its default export,
       which for CommonJS is `module.exports` itself. So that is the
       plugin, with every export of the package on it as well. */
    footer:
      'module.exports = Object.assign(module.exports.default, module.exports);',
  },
]);
