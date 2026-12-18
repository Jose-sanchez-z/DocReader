// Reserve space for pages but only retain canvases around the viewport.
export async function continuous(
  model,
  root,
  container,
  index,
  zoom,
  crop,
  onError,
) {
  const width = root.clientWidth,
    first = document.createElement("div");
  first.className = "pdf-paper";
  container.replaceChildren(first);
  await model.draw(index, first, width, zoom, crop);
  if (!container.contains(first) || !root.isConnected) return;
  const estimate = first.offsetHeight;
  const pages = Array.from({ length: model.count }, (_, i) => {
    const box = document.createElement("div");
    box.className = "paper-slot";
    box.dataset.index = i;
    if (i === index) box.append(first);
    else box.style.height = estimate + "px";
    return box;
  });
  container.replaceChildren(...pages);
  const observer = new IntersectionObserver(
    (entries) => {
      for (const { target, isIntersecting } of entries) {
        if (!isIntersecting) {
          target.style.height = target.offsetHeight + "px";
          target.replaceChildren();
        } else if (!target.firstChild) {
          const canvas = document.createElement("div");
          canvas.className = "pdf-paper";
          target.append(canvas);
          model
            .draw(+target.dataset.index, canvas, width, zoom, crop)
            .then(() => {
              if (canvas.isConnected) target.style.height = "auto";
            })
            .catch(onError);
        }
      }
    },
    { root, rootMargin: "75% 0px" },
  );
  pages.forEach((el) => observer.observe(el));
  return {
    dispose: () => observer.disconnect(),
    pages,
    current() {
      let lo = 0,
        hi = pages.length;
      const top = root.scrollTop + Math.min(80, root.clientHeight * 0.2);
      while (lo + 1 < hi) {
        const m = (lo + hi) >> 1;
        if (pages[m].offsetTop <= top) lo = m;
        else hi = m;
      }
      return lo;
    },
  };
}
