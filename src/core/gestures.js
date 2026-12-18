export function createGestures({
  isSource,
  model,
  zoom,
  paged,
  body,
  resizeZoom,
  selection,
  step,
}) {
  let touchStart, pinch;
  function bindGestures(node) {
    const dist = (e) =>
      Math.hypot(
        e.touches[0].clientX - e.touches[1].clientX,
        e.touches[0].clientY - e.touches[1].clientY,
      );
    function start(e) {
      touchStart = e.touches.length === 1 ? e.touches[0] : null;
      if (e.touches.length === 2 && !isSource.value) {
        pinch = { distance: dist(e), scale: 1 };
        e.preventDefault();
      }
    }
    function move(e) {
      if (!pinch || e.touches.length !== 2) return;
      e.preventDefault();
      pinch.scale = Math.min(
        4 / zoom.value,
        Math.max(0.7 / zoom.value, dist(e) / pinch.distance),
      );
      if (body.value) body.value.style.transform = "scale(" + pinch.scale + ")";
    }
    function end(e) {
      if (pinch) {
        const scale = pinch.scale;
        pinch = touchStart = null;
        if (body.value) body.value.style.transform = "";
        resizeZoom(zoom.value * (scale - 1));
      } else if (
        touchStart &&
        (model.slide || paged.value) &&
        zoom.value <= 1 &&
        !selection()
      ) {
        const dx = touchStart.clientX - e.changedTouches[0].clientX,
          dy = touchStart.clientY - e.changedTouches[0].clientY;
        if (Math.abs(dx) > 55 && Math.abs(dx) > Math.abs(dy) * 1.8)
          step(Math.sign(dx));
        touchStart = null;
      }
    }
    const handlers = {
      touchstart: start,
      touchmove: move,
      touchend: end,
      touchcancel: end,
    };
    for (const [name, fn] of Object.entries(handlers))
      node.addEventListener(name, fn, { passive: false });
    return () => {
      for (const [name, fn] of Object.entries(handlers))
        node.removeEventListener(name, fn);
    };
  }
  return bindGestures;
}
