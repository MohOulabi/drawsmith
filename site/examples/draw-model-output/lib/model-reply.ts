// Stands in for your model. It plays back one reply a few characters at a
// time, the way a model's stream arrives.

const REPLY = `Here is the refund flow you asked for.

\`\`\`mermaid
flowchart TD
  ask([Customer asks for a refund]) --> check{Paid in the last 30 days?}
  check -->|yes| card[Refund to the card]
  check -->|no| credit[Offer store credit]
  card --> mail[Email a receipt]
  credit --> mail
  click card "https://example.com/refunds"
  click credit call offerCredit()
\`\`\`

The email goes out on both paths.`;

// [!mark stream:6] [!note Swap this for your model's text stream. It only has to give back pieces of text in order.]
export async function* streamReply(_prompt: string): AsyncGenerator<string> {
  for (let at = 0; at < REPLY.length; at += 8) {
    await new Promise(resolve => setTimeout(resolve, 40));
    yield REPLY.slice(at, at + 8);
  }
}
