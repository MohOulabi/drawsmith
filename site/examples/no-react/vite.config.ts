export default {
  // [!mark optimize:4] [!note Only the dev server reads these lines. They let it load the worker that lays the diagram out.]
  optimizeDeps: {
    exclude: ['@drawsmith/core'],
    include: ['@drawsmith/core > elkjs/lib/elk.bundled.js'],
  },
};
