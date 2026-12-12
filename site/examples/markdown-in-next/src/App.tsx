// [!mark import] [!note By the time this runs, every fence in the page is a drawn picture. Nothing draws in the browser.]
import Guide from './guide.mdx';

export default function App() {
  return (
    <article
      style={{ width: '100%', maxWidth: 768, margin: '0 auto', padding: 32 }}
    >
      <Guide />
    </article>
  );
}
