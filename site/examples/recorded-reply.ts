// A model's reply, recorded as it streamed in: each piece of text with the
// milliseconds since the one before. Played back, it arrives as the real
// reply did, with no model and no key.
export interface Piece {
  wait: number;
  text: string;
}

const REPLY = `Here is how a pull request gets merged:

\`\`\`mermaid
flowchart TD
  open([Pull request opened]) --> checks[Checks run]
  checks --> passed{Checks pass?}
  passed -->|No| fix[Author fixes it]
  fix --> checks
  passed -->|Yes| review[Review]
  review --> approved{Approved?}
  approved -->|Changes asked| fix
  approved -->|Yes| merge[Merge to main]
  merge --> deploy([Deployed])
\`\`\``;

/** The reply cut where a model's stream cut it: pieces of two to nine
 *  characters, a little apart, with a longer pause now and then. */
export const RECORDED: readonly Piece[] = (() => {
  const pieces: Piece[] = [];
  let at = 0;
  let n = 0;
  while (at < REPLY.length) {
    n++;
    const size = 2 + ((n * 7) % 8);
    pieces.push({
      wait: n % 23 === 0 ? 260 : 28 + ((n * 13) % 30),
      text: REPLY.slice(at, at + size),
    });
    at += size;
  }
  return pieces;
})();
