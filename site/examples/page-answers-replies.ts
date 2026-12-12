/* The model example asks `/api/reply` for a reply, and the docs have no
   server. Importing this file answers it in the page, once, from the
   example's own stand-in, piece by piece. In an app the example's route
   answers it. */
import { streamReply } from './draw-model-output/lib/model-reply';

/** Milliseconds the page waits before each piece, on top of the stand-in's
 *  own pause, so a reader can slow the reply down to watch the line still
 *  being written held back. */
export const replyPace = { extra: 0 };

if (typeof window !== 'undefined' && !('drawsmithAnswersReplies' in window)) {
  Object.assign(window, { drawsmithAnswersReplies: true });
  const send = window.fetch.bind(window);
  window.fetch = (input, init) => {
    if (String(input) !== '/api/reply' || init?.method !== 'POST')
      return send(input, init);
    const encoder = new TextEncoder();
    const body = new ReadableStream<Uint8Array>({
      async start(controller) {
        for await (const piece of streamReply('')) {
          if (replyPace.extra)
            await new Promise(done => setTimeout(done, replyPace.extra));
          // A request the page stopped ends as a stopped fetch does.
          if (init?.signal?.aborted) {
            controller.error(new DOMException('Stopped', 'AbortError'));
            return;
          }
          controller.enqueue(encoder.encode(piece));
        }
        controller.close();
      },
    });
    return Promise.resolve(new Response(body));
  };
}
