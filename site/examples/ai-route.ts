// app/api/diagram/route.ts in a Next.js app: a route that asks a model
// for a diagram and streams its reply back as it is written. The model is
// named by a plain string, which the AI SDK sends through its gateway; the
// key comes from the server's environment, never from this file.
import {
  createUIMessageStreamResponse,
  streamText,
  toUIMessageStream,
} from 'ai';

// Let a long reply finish streaming.
export const maxDuration = 30;

const INSTRUCTIONS = `You draw diagrams. Answer with one short sentence,
then the diagram as Mermaid inside a \`\`\`mermaid fence, and nothing after it.
Use flowchart LR unless the person asks for another kind.`;

export async function POST(request: Request): Promise<Response> {
  const { prompt }: { prompt: string } = await request.json();
  const result = streamText({
    model: 'anthropic/claude-sonnet-5.5',
    instructions: INSTRUCTIONS,
    prompt,
  });
  return createUIMessageStreamResponse({
    stream: toUIMessageStream({ stream: result.stream }),
  });
}
