/** Measure the drawn SVG fingertip, not just the CSS coordinates intended for it. */
export function idleHand(page) {
  return page.evaluate(() => {
    const tool = window.__game().hintTool;
    const hand = document.querySelector('.hand.show[data-g="point"]');
    const slot = document.querySelector(`.slot[data-tool="${tool}"]`)?.getBoundingClientRect();
    const svg = hand?.querySelector('svg');
    if (!slot || !svg) return { tool, aligned: false, inView: false };
    const tip = new DOMPoint(50.5, 3).matrixTransform(svg.getScreenCTM());
    const glove = svg.getBoundingClientRect();
    return {
      tool,
      aligned: Math.abs(tip.x - (slot.left + slot.width / 2)) < slot.width * 0.2 &&
        tip.y >= slot.top && tip.y <= slot.bottom,
      inView: glove.left >= -1 && glove.top >= -1 && glove.right <= innerWidth + 1 && glove.bottom <= innerHeight + 1,
      glowing: document.querySelector('.tray.nudge .slot.lure')?.dataset.tool === tool,
    };
  });
}
