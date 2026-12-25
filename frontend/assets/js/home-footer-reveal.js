(() => {
  "use strict";

  const footer = document.querySelector(".footer");
  if (!footer || !window.matchMedia("(min-width: 901px)").matches) return;

  const root = document.documentElement;
  let ticking = false;

  const clamp = value => Math.max(0, Math.min(1, value));

  function measure() {
    root.style.setProperty("--footer-reveal-height", `${footer.offsetHeight}px`);
    update();
  }

  function update() {
    ticking = false;
    const footerHeight = Math.max(1, footer.offsetHeight);
    const maximum = Math.max(1, root.scrollHeight - innerHeight);
    const start = maximum - footerHeight;
    const progress = clamp((scrollY - start) / footerHeight);
    root.style.setProperty("--footer-reveal-progress", progress.toFixed(4));
    footer.classList.toggle("is-footer-active", progress > .025);
  }

  function requestUpdate() {
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(update);
  }

  root.classList.add("footer-reveal-enabled");
  new ResizeObserver(measure).observe(footer);
  window.addEventListener("scroll", requestUpdate, { passive:true });
  window.addEventListener("resize", measure);
  measure();
})();
