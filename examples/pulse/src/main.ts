import '@drawsmith/core/fonts.css';
import './style.css';

const params = new URLSearchParams(location.search);
const pages = {
  branches: () => import('./garden-page'),
  sequencer: () => import('./sequencer-page'),
  metro: () => import('./metro-page'),
  milestones: () => import('./milestones-page'),
};
const demo = params.get('demo');
const name = Object.keys(pages).find(key => key === demo) as
  | keyof typeof pages
  | undefined;
const page = name ?? 'branches';
document.body.dataset.page = page;
const look = params.get('look');
if (look) document.body.dataset.look = look;
for (const link of document.querySelectorAll<HTMLAnchorElement>('nav a')) {
  const address = new URL(link.href);
  if (address.searchParams.get('demo') === page) {
    link.setAttribute('aria-current', 'page');
    document.title = `${link.textContent} · Pulse · Drawsmith`;
  }
  if (look) address.searchParams.set('look', look);
  link.href = address.href;
}
const zoom = document.querySelector<HTMLButtonElement>('#zoom');
const drawing = document.querySelector('#drawing');
if (zoom && drawing)
  zoom.onclick = () => {
    const large = drawing.classList.toggle('enlarged');
    zoom.textContent = large ? 'Fit' : 'Enlarge';
    zoom.setAttribute('aria-pressed', String(large));
    drawing.scrollLeft = (drawing.scrollWidth - drawing.clientWidth) / 2;
  };
void pages[page]();
