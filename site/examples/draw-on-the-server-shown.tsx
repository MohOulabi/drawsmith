import ServerPage from './draw-on-the-server/app/page';
import ReleasePage from './draw-on-the-server/app/release/page';

/** Both pages of the server example, drawn when the site is built: the
 *  Server Component first, then the drawing prepared for a client. */
export function DrawOnTheServerShown() {
  return (
    <>
      <ServerPage />
      <ReleasePage />
    </>
  );
}
