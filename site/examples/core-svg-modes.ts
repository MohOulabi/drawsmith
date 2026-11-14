import { prepareRender, writePrepared } from '@drawsmith/core/render';

// One layout, two pictures: read, measure and lay out once, then write
// the light and the dark SVG from it.
export async function lightAndDark(source: string) {
  const prepared = await prepareRender(source, { title: 'A flow' });
  if (prepared.status !== 'ok') return null;
  return {
    light: writePrepared(prepared, { colors: 'light' }),
    dark: writePrepared(prepared, { colors: 'dark' }),
  };
}
