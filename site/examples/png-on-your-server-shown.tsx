import { GET } from './png-on-your-server/app/api/shipping/png/route';
import { type MadePng, PngAddresses } from './png-on-your-server-addresses';

/** The two addresses the PNG page asks for, drawn by the example's own
 *  route when the site is built. The site keeps `fonts/NotoSansJP-Regular.ttf`
 *  cut down to the characters the flow uses, where the route looks for it. */
export async function PngOnYourServerShown() {
  const made: MadePng[] = [];
  for (const address of [
    '/api/shipping/png',
    '/api/shipping/png?colors=dark&background=none',
  ]) {
    const response = await GET(new Request(`http://localhost${address}`));
    if (!response.ok)
      throw new Error(`the PNG route failed: ${await response.text()}`);
    const bytes = Buffer.from(await response.arrayBuffer());
    made.push({
      address,
      src: `data:image/png;base64,${bytes.toString('base64')}`,
      width: bytes.readUInt32BE(16),
      height: bytes.readUInt32BE(20),
    });
  }
  return <PngAddresses made={made} />;
}
