(() => {
  "use strict";

  const section = document.querySelector(".platform-stack");
  if (!section) return;

  const layers = [...section.querySelectorAll("[data-stack-layer]")];
  const layerAnchors = [...section.querySelectorAll(".stack-slab-link")];
  const layerLinks = [...section.querySelectorAll("[data-stack-layer-link]")];
  const visual = section.querySelector(".platform-stack__visual");
  const progressBar = section.querySelector("[data-stack-progress]");
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  let ticking = false;
  let connectorAnimation = 0;
  const clamp = value => Math.max(0, Math.min(1, value));

  function positionLayerLinks() {
    if (!visual) return;
    const visualRect = visual.getBoundingClientRect();
    layers.forEach((layer, index) => {
      const link = layerLinks[index];
      const matrix = layer.getScreenCTM();
      const svg = layer.ownerSVGElement;
      if (!link || !matrix || !svg) return;
      const point = svg.createSVGPoint();
      point.x = Number(layer.dataset.stackAnchorX || 616);
      point.y = Number(layer.dataset.stackAnchorY || 91);
      const origin = point.matrixTransform(matrix);
      link.style.left = `${(origin.x - visualRect.left + 115).toFixed(2)}px`;
      link.style.top = `${(origin.y - visualRect.top).toFixed(2)}px`;
    });
  }

  function animateConnectors(duration = 380) {
    if (connectorAnimation) cancelAnimationFrame(connectorAnimation);
    const startedAt = performance.now();
    const frame = now => {
      positionLayerLinks();
      if (now - startedAt < duration) connectorAnimation = requestAnimationFrame(frame);
      else connectorAnimation = 0;
    };
    connectorAnimation = requestAnimationFrame(frame);
  }

  function setHoveredLayer(index, hovered) {
    const link = layerLinks[index];
    if (!link) return;
    link.classList.toggle("is-hovered", hovered);
    animateConnectors();
  }

  layerAnchors.forEach((anchor, index) => {
    anchor.addEventListener("pointerenter", () => setHoveredLayer(index, true));
    anchor.addEventListener("pointerleave", () => setHoveredLayer(index, false));
    anchor.addEventListener("focus", () => setHoveredLayer(index, true));
    anchor.addEventListener("blur", () => setHoveredLayer(index, false));
  });

  function render() {
    ticking = false;
    if (reducedMotion) {
      section.style.setProperty("--stack-progress", "1");
      layers.forEach(layer => {
        layer.style.setProperty("--entry-y", "0px");
        layer.style.setProperty("--entry-scale", "1");
        layer.style.setProperty("--layer-opacity", "1");
      });
      layerLinks.forEach((link, index) => link.classList.toggle("is-active", index === layerLinks.length - 1));
      return;
    }

    const rect = section.getBoundingClientRect();
    const distance = Math.max(1, section.offsetHeight - window.innerHeight);
    const progress = clamp(-rect.top / distance);
    section.classList.toggle("is-fixed", rect.top <= 0 && rect.bottom >= window.innerHeight);
    section.classList.toggle("is-complete", rect.bottom < window.innerHeight);
    section.style.setProperty("--stack-progress", progress.toFixed(4));
    if (progressBar) progressBar.style.transform = `scaleY(${progress.toFixed(4)})`;

    let activeLink = -1;
    layers.forEach((layer, index) => {
      const start = .05 + index * .145;
      const reveal = clamp((progress - start) / .22);
      const ease = 1 - Math.pow(1 - reveal, 3);
      layer.style.setProperty("--entry-y", `${((1 - ease) * 90).toFixed(2)}px`);
      layer.style.setProperty("--entry-scale", (.97 + ease * .03).toFixed(4));
      layer.style.setProperty("--layer-opacity", clamp(reveal * 1.8).toFixed(4));
      if (reveal > .42) activeLink = index;
    });
    layerLinks.forEach((link, index) => link.classList.toggle("is-active", index === activeLink));
    positionLayerLinks();
  }

  function requestRender() {
    if (ticking) return;
    ticking = true;
    window.requestAnimationFrame(render);
  }

  window.addEventListener("scroll", requestRender, { passive: true });
  window.addEventListener("resize", requestRender);
  render();
})();
