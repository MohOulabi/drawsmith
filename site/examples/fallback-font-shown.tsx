import {
  shippingPngAfter,
  shippingPngBefore,
} from './fallback-font/lib/shipping-png';

/** One PNG the example drew when the site was built, with the codes of
 *  the warnings that came with it. */
interface Drawn {
  title: string;
  src: string;
  codes: string[];
}

/** A PNG result as an image address and its warning codes. */
async function drawn(
  title: string,
  make: () => ReturnType<typeof shippingPngBefore>
): Promise<Drawn> {
  const result = await make();
  if (result.status !== 'ok')
    throw new Error(`the PNG could not be drawn: ${result.status}`);
  return {
    title,
    src: `data:image/png;base64,${Buffer.from(result.png).toString('base64')}`,
    codes: [...new Set(result.warnings.map(w => w.code))],
  };
}

/** The two PNGs of the example, before and after the fallback font,
 *  drawn by its own functions when the site is built. The site keeps
 *  `fonts/NotoSansJP-Regular.ttf` cut down to the characters the flow
 *  uses. */
export async function FallbackFontShown() {
  const pictures = [
    await drawn('Before: the bundled fonts only', shippingPngBefore),
    await drawn('After: with the Japanese font added', shippingPngAfter),
  ];
  return (
    <div className='flex flex-col gap-4'>
      {pictures.map(p => (
        <figure key={p.title} className='m-0 flex flex-col gap-1'>
          <figcaption className='text-sm'>
            {p.title}.{' '}
            {p.codes.length
              ? `Warnings: ${p.codes.join(', ')}.`
              : 'No warnings.'}
          </figcaption>
          <img
            src={p.src}
            alt={
              p.codes.includes('glyph-missing')
                ? 'The shipping flow with each Japanese letter drawn as an empty box beside the English words.'
                : 'The shipping flow: 注文 Order, 梱包 Pack, 発送 Ship, 届いた Delivered.'
            }
            style={{ width: '100%', height: 'auto', backgroundColor: '#fff' }}
          />
        </figure>
      ))}
    </div>
  );
}
