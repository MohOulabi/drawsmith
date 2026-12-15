import { type RefObject, useLayoutEffect } from 'react';

const body = '[data-drawsmith-piece="body"]';
const timing = { duration: 300, easing: 'cubic-bezier(.25,.1,.25,1)' };

function measure(frame: SVGPathElement, node: SVGGElement) {
  const { x, y, width, height } = frame.getBBox();
  const people = node.querySelector<SVGPathElement>(
    '[data-drawsmith-piece="people"]'
  );
  return {
    x,
    y,
    width,
    height,
    people: people ? people.getBBox().y - y : null,
  };
}
type Box = ReturnType<typeof measure>;

/** Drawsmith moves each group from its previous corner, except when a
 * growing box covers the old one. Align both cases to the previous center.
 * The frame, text and sockets then share a single translation and timing. */
function resize(node: SVGGElement, previous: Box, next: Box) {
  const travel = node
    .getAnimations()
    .find(
      a =>
        a.effect instanceof KeyframeEffect &&
        a.effect.getKeyframes().some(frame => frame.transform)
    );
  const timeline = travel?.effect?.getTiming();
  const options = timeline
    ? {
        duration: Number(timeline.duration) || timing.duration,
        easing: timeline.easing,
      }
    : timing;
  const dx = (previous.width - next.width) / 2;
  const dy = (previous.height - next.height) / 2;
  const sx = previous.width / next.width;
  const sy = previous.height / next.height;
  const x = dx + (travel ? 0 : previous.x - next.x);
  const y = dy + (travel ? 0 : previous.y - next.y);
  if (x || y)
    node.animate(
      [{ translate: `${x}px ${y}px` }, { translate: '0px 0px' }],
      options
    );
  function move(selector: string, transform: string) {
    for (const part of node.querySelectorAll(selector)) {
      part.animate([{ transform }, { transform: 'none' }], options);
    }
  }
  move(`${body}, [data-drawsmith-piece="rim"]`, `scale(${sx},${sy})`);
  move('.commit-summary', `translateY(${-dy}px)`);
  if (dx) {
    move('.commit-band', `scaleX(${sx})`);
    move('.commit-left, .port-left', `translateX(${-dx}px)`);
    move('.commit-right, .port-right', `translateX(${dx}px)`);
  }
  if (next.people === null) return;
  if (previous.people !== null) {
    // Keep the controls in place. Opening Files pushes only the following
    // header down, without replaying the card's entrance animation.
    move('.commit-extra', `translateY(${-dy}px)`);
    move('.commit-people', `translateY(${previous.people - next.people}px)`);
  } else {
    node.querySelector('.commit-extra')?.animate(
      [
        { opacity: 0, transform: 'translateY(-5px)' },
        { opacity: 1, transform: 'none' },
      ],
      { ...timing, delay: 90, duration: 210, fill: 'backwards' }
    );
  }
}

/** Watch the SVG, since the scene may finish after React commits. */
export function useNodeMotion(canvas: RefObject<HTMLElement | null>) {
  useLayoutEffect(() => {
    const root = canvas.current;
    if (!root) return;
    const reduce = matchMedia('(prefers-reduced-motion: reduce)');
    const boxes = new Map<string, Box>();
    function update() {
      for (const el of root?.querySelectorAll<SVGPathElement>(body) ?? []) {
        const node = el.closest<SVGGElement>('[data-drawsmith-kind="node"]');
        const key = node?.dataset.drawsmithId;
        if (!node || !key) continue;
        const next = measure(el, node);
        if (!next.width || !next.height) continue;
        const previous = boxes.get(key);
        boxes.set(key, next);
        if (!previous || reduce.matches) continue;
        if (
          previous.width !== next.width ||
          previous.height !== next.height ||
          previous.people !== next.people
        )
          resize(node, previous, next);
      }
    }
    const observer = new MutationObserver(records => {
      if (
        records.some(
          r =>
            r.type === 'childList' ||
            (r.target instanceof Element && r.target.matches(body))
        )
      )
        update();
    });
    update();
    observer.observe(root, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ['d'],
    });
    return () => observer.disconnect();
  }, [canvas]);
}

/** Wait for Drawsmith's movement and the final highlight together.
 * A fast-forward has no new commits, so highlight the updated tip. */
export async function highlightResult(
  canvas: HTMLElement,
  keys: Set<string>,
  saving: boolean,
  signal: AbortSignal,
  ready: () => boolean
) {
  // Drawsmith may finish the layout several frames after React updates
  // the controls. Wait for the result, including newly created commits.
  // A missing node must never block the controls indefinitely.
  const deadline = performance.now() + 750;
  let targets: SVGGElement[] = [];
  do {
    await new Promise<number>(resolve => requestAnimationFrame(resolve));
    if (signal.aborted) return;
    targets = Array.from(
      canvas.querySelectorAll<SVGGElement>('[data-drawsmith-kind="node"]')
    ).filter(node => keys.has(node.dataset.drawsmithId ?? ''));
  } while (
    (!ready() || targets.length < keys.size) &&
    performance.now() < deadline
  );

  const highlights: Animation[] = [];
  const movement: Animation[] = [];
  for (const node of targets) {
    const frame = node.querySelector(body);
    if (!frame) continue;
    movement.push(...node.getAnimations());
    const pulse = frame.animate(
      [
        {},
        {
          stroke: saving ? 'var(--teal)' : 'var(--accent)',
          strokeWidth: 3.6,
          strokeOpacity: 1,
          offset: 0.36,
        },
        {},
      ],
      {
        duration: saving ? 1050 : 1350,
        delay: Math.min(4, highlights.length) * 80,
        easing: 'ease-in-out',
      }
    );
    highlights.push(pulse);
  }
  signal.addEventListener(
    'abort',
    () => {
      for (const pulse of highlights) pulse.cancel();
    },
    { once: true }
  );
  await Promise.allSettled([...movement, ...highlights].map(a => a.finished));
}
