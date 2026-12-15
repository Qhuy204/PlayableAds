/**
 * Boot loading screen. Its markup is in index.html and its CSS in styles.css, both ahead of the
 * bundle, so the screen paints before the 3D scene is built. Boot reports progress between
 * phases and yields a frame each time so the bar can move; the egg wobble and the bar's
 * transition run on the compositor, so they keep animating through long synchronous phases.
 */
const loader = () => document.getElementById('loader');

/** Progress from 0 to 1. */
export function setLoad(p: number): void {
  loader()?.style.setProperty('--p', Math.max(0, Math.min(1, p)).toFixed(3));
}

/** Fade the loading screen out once the first scene frame is on screen, then remove it. */
export function hideLoader(): void {
  const el = loader();
  if (!el) return;
  setLoad(1);
  el.classList.add('done');
  window.setTimeout(() => el.remove(), 400);
}

/**
 * Wait until the browser has had a chance to paint. With `frames = 2` the first frame has also
 * been presented, not just committed: boot calls it that way before creating the WebGL context,
 * which otherwise holds the loader's first frame back. Hidden webviews pause requestAnimationFrame,
 * so a timer resolves it as well: boot must never stall on a page that is not visible yet.
 */
export function nextPaint(frames = 1): Promise<void> {
  return new Promise((resolve) => {
    let done = false;
    const go = () => { if (!done) { done = true; resolve(); } };
    const tick = () => { if (--frames > 0) requestAnimationFrame(tick); else window.setTimeout(go, 0); };
    requestAnimationFrame(tick);
    window.setTimeout(go, 50 + 30 * frames);
  });
}
