import { streamReply } from './model-reply';

export async function POST(request: Request): Promise<Response> {
  const { prompt } = (await request.json()) as { prompt: string };
  const encoder = new TextEncoder();
  // [!mark route:8] [!note Your model's key stays on your server. The browser only ever sees the text.]
  const body = new ReadableStream<Uint8Array>({
    async start(controller) {
      for await (const piece of streamReply(prompt)) {
        controller.enqueue(encoder.encode(piece));
      }
      controller.close();
    },
  });
  return new Response(body, {
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
  });
}
