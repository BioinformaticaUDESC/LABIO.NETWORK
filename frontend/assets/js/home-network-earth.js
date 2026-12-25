(() => {
  "use strict";

  const section = document.querySelector(".network-earth");
  if (!section) return;

  const API_BASE = "https://api.labio.network";
  const visual = section.querySelector(".network-earth__visual");
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  let revealTicking = false;

  const clamp = value => Math.max(0, Math.min(1, value));

  function renderEarthReveal() {
    revealTicking = false;
    if (!visual || reducedMotion) return;
    const rect = section.getBoundingClientRect();
    const desktopScene = window.innerWidth > 1120;
    const sceneDistance = Math.max(1, section.offsetHeight - window.innerHeight);
    const revealDistance = Math.max(180, Math.min(sceneDistance * .72, window.innerHeight * .38));
    const progress = desktopScene
      ? clamp((24 - rect.top) / revealDistance)
      : clamp((window.innerHeight * .96 - rect.top) / (window.innerHeight * .8));
    const eased = progress * progress * (3 - 2 * progress);
    visual.style.setProperty("--earth-scale", (.18 + eased * .82).toFixed(4));
    visual.style.setProperty("--earth-opacity", clamp(progress * 2.5).toFixed(4));
    visual.style.setProperty("--earth-shift", `${((1 - eased) * 170).toFixed(2)}px`);
  }

  function requestEarthReveal() {
    if (revealTicking) return;
    revealTicking = true;
    window.requestAnimationFrame(renderEarthReveal);
  }

  if (visual && !reducedMotion) {
    section.classList.add("has-scroll-reveal");
    window.addEventListener("scroll", requestEarthReveal, { passive: true });
    window.addEventListener("resize", requestEarthReveal);
    renderEarthReveal();
  }

  const icons = {
    nodes: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="5" r="2.5"/><circle cx="5" cy="18" r="2.5"/><circle cx="19" cy="18" r="2.5"/><path d="M10.7 7.2 6.3 15.8M13.3 7.2l4.4 8.6M7.5 18h9"/></svg>',
    online: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5a7 7 0 0 1 14 0"/><path d="M8 12.5a4 4 0 0 1 8 0"/><circle cx="12" cy="13" r="1.3"/><path d="M12 14.5V20"/></svg>',
    mobile: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="6.5" y="2" width="11" height="20" rx="2.6"/><path d="M9.5 5h5"/><circle cx="12" cy="18.5" r=".8"/></svg>',
    desktop: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 21h8M12 16v5"/></svg>',
    server: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="3" width="18" height="7" rx="2"/><rect x="3" y="14" width="18" height="7" rx="2"/><path d="M7 6.5h.01M7 17.5h.01M11 6.5h6M11 17.5h6"/></svg>',
    score: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 18a8 8 0 1 1 16 0"/><path d="m12 13 4-4"/><circle cx="12" cy="13" r="1.2"/><path d="M6 18h12"/></svg>'
  };

  section.querySelectorAll("[data-icon]").forEach(element => {
    element.innerHTML = icons[element.dataset.icon] || icons.nodes;
  });

  const number = value => new Intl.NumberFormat("pt-BR").format(Number(value || 0));
  const escapeHtml = value => String(value).replace(/[&<>'"]/g, character => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", "'": "&#39;", '"': "&quot;"
  })[character]);
  const setStat = (name, value) => {
    section.querySelectorAll(`[data-network-stat="${name}"]`).forEach(element => {
      const next = Number(value || 0);
      const previous = Number(element.dataset.rawValue ?? next);
      element.dataset.rawValue = String(next);
      if (previous === next || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
        element.textContent = name === "average_score"
          ? next.toLocaleString("pt-BR", { maximumFractionDigits: 1 })
          : number(next);
        return;
      }
      const started = performance.now();
      const duration = 520;
      const draw = now => {
        const progress = Math.min(1, (now - started) / duration);
        const eased = 1 - Math.pow(1 - progress, 3);
        const current = previous + (next - previous) * eased;
        element.textContent = name === "average_score"
          ? current.toLocaleString("pt-BR", { maximumFractionDigits: 1 })
          : number(Math.round(current));
        if (progress < 1) window.requestAnimationFrame(draw);
      };
      window.requestAnimationFrame(draw);
    });
  };

  const syncDeviceBadges = stats => {
    ["mobile", "desktop", "server"].forEach(type => {
      const visible = Number(stats?.[type] || 0) > 0;
      section.querySelectorAll(`[data-network-device="${type}"]`).forEach(element => {
        element.hidden = !visible;
        element.setAttribute("aria-hidden", String(!visible));
      });
    });
  };

  const deviceIcon = type => icons[String(type || "").toLowerCase()] || icons.nodes;
  const statusLabel = status => status === "busy" ? "Em uso" : status === "online" ? "Online" : "Offline";

  function renderNodes(nodes) {
    const container = section.querySelector("[data-network-nodes]");
    if (!container) return;

    const selected = [...nodes]
      .sort((a, b) => Number(["online", "busy"].includes(b.status)) - Number(["online", "busy"].includes(a.status)))
      .slice(0, 4);

    if (!selected.length) {
      container.innerHTML = '<div class="network-earth__loading">Nenhum dispositivo cadastrado.</div>';
      return;
    }

    container.innerHTML = selected.map(node => {
      const type = String(node.device_type || "node").toLowerCase();
      const name = escapeHtml(node.name || "Dispositivo da rede");
      const platform = escapeHtml(node.platform || type);
      const status = ["online", "busy"].includes(node.status) ? node.status : "offline";
      return `<div class="network-earth__node">
        <span class="network-earth__node-icon" aria-hidden="true">${deviceIcon(type)}</span>
        <span><b>${name}</b><small>${platform}</small></span>
        <span class="network-earth__status ${status}">${statusLabel(status)}</span>
      </div>`;
    }).join("");
  }

  async function updateNetwork() {
    const [statsResult, nodesResult] = await Promise.allSettled([
      fetch(`${API_BASE}/network/public-stats`, { cache: "no-store" }),
      fetch(`${API_BASE}/network/public-nodes`, { cache: "no-store" })
    ]);
    const note = section.querySelector(".network-earth__note");
    let stats = null;
    let nodes = [];
    if (statsResult.status === "fulfilled" && statsResult.value.ok) {
      try {
        stats = await statsResult.value.json();
        ["total", "online", "mobile", "desktop", "server", "average_score"].forEach(key => setStat(key, stats[key]));
        syncDeviceBadges(stats);
        if (note) note.innerHTML = "<span></span> Dados públicos atualizados diretamente pela LABIO.NETWORK.";
      } catch (_) {
        stats = null;
        if (note) note.textContent = "Contagem temporariamente indisponível. Os traços não significam zero.";
      }
    } else if (note) {
      note.textContent = "Contagem temporariamente indisponível. Os traços não significam zero.";
    }
    try {
      if (nodesResult.status !== "fulfilled" || !nodesResult.value.ok) throw new Error("nodes unavailable");
      const loaded = await nodesResult.value.json();
      nodes = Array.isArray(loaded) ? loaded : [];
      renderNodes(nodes);
    } catch (_) {
      const container = section.querySelector("[data-network-nodes]");
      if (container) container.innerHTML = '<div class="network-earth__loading">A rede não respondeu agora. Tentaremos novamente.</div>';
    }
    if (stats || nodes.length) {
      window.dispatchEvent(new CustomEvent("labio-network:update", { detail: { stats, nodes } }));
    }
  }

  let sectionVisible = false;
  if ("IntersectionObserver" in window) {
    const observer = new IntersectionObserver(entries => {
      const visible = entries.some(entry => entry.isIntersecting);
      if (visible && !sectionVisible) updateNetwork();
      sectionVisible = visible;
    }, { rootMargin: "150px" });
    observer.observe(section);
  } else {
    sectionVisible = true;
    updateNetwork();
  }
  window.setInterval(() => {
    if (document.visibilityState === "visible" && sectionVisible) updateNetwork();
  }, 60000);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible" && sectionVisible) updateNetwork();
  });
  window.addEventListener("online", () => {
    if (sectionVisible) updateNetwork();
  });
})();
