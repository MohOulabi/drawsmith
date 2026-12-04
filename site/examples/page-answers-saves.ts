/* The examples that save to `/api/diagram` or `/api/workflow` run on
   pages with no server. Importing this file answers their save in the
   page, once, so their bar says Saved. In an app the example's own route
   answers it. */
/** The routes the examples save to. */
const SAVES = new Set(['/api/diagram', '/api/workflow']);

if (typeof window !== 'undefined' && !('drawsmithAnswersSaves' in window)) {
  Object.assign(window, { drawsmithAnswersSaves: true });
  const send = window.fetch.bind(window);
  window.fetch = (input, init) =>
    SAVES.has(String(input)) && init?.method === 'PUT'
      ? Promise.resolve(new Response(null, { status: 204 }))
      : send(input, init);
}
