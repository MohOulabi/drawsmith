/* The docs site has no server, so its PDF example's button is answered by
   PDFs the example's route made (`site/public/examples/pdf-export`). They
   are held here to what the route makes now, byte for byte, with the page
   sizes the page says. */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { GET } from '../site/examples/pdf-export/app/api/diagram/pdf/route';
import { PDF_PAGE_SIZES } from '../site/examples/pdf-export-sizes';

const KEPT = join(import.meta.dirname, '../site/public/examples/pdf-export');

describe('the PDF example answered in the page', () => {
  for (const [paper, size] of Object.entries(PDF_PAGE_SIZES))
    it(`keeps the route's ${paper} PDF`, async () => {
      const response = await GET(
        new Request(`http://localhost/api/diagram/pdf?paper=${paper}`)
      );
      expect(response.headers.get('x-page-size')).toBe(size);
      const made = new Uint8Array(await response.arrayBuffer());
      expect(made).toEqual(
        new Uint8Array(readFileSync(join(KEPT, `${paper}.pdf`)))
      );
    });
});
