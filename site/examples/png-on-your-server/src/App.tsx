// [!mark addresses:7] [!note The address names the colours and the ground, so a picture is a plain link.]
const PICTURES = [
  { label: 'Light', src: '/api/shipping/png' },
  {
    label: 'Dark, on a see-through ground',
    src: '/api/shipping/png?colors=dark&background=none',
  },
];

export default function App() {
  return (
    <main
      style={{ width: '100%', maxWidth: 768, margin: '0 auto', padding: 32 }}
    >
      {PICTURES.map(picture => (
        <figure key={picture.src} style={{ margin: '0 0 24px' }}>
          {/* [!mark img] [!note Your server draws the PNG. The page only shows it.] */}
          <img
            src={picture.src}
            alt='The shipping flow: order, pack, ship, delivered'
            style={{ maxWidth: '100%' }}
          />
          <figcaption>{picture.label}</figcaption>
        </figure>
      ))}
    </main>
  );
}
