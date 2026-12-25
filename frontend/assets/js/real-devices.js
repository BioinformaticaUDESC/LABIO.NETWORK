(() => {
  "use strict";

  const api = ["localhost", "127.0.0.1", "0.0.0.0"].includes(location.hostname)
    ? `${location.protocol}//${location.hostname}:8001`
    : "https://api.labio.network";
  const clean = value => String(value ?? "").replace(/[&<>"']/g, char => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;"
  }[char]));
  const authHeaders = () => {
    const token = localStorage.getItem("labio_access_token");
    return token ? { Authorization: `Bearer ${token}` } : {};
  };
  const isActive = node => ["online", "busy", "running"].includes(String(node.status || "").toLowerCase());
  const typeOf = node => {
    const supplied = String(node.device_type || "").toLowerCase();
    if (["mobile", "desktop", "server"].includes(supplied))
      return supplied.charAt(0).toUpperCase() + supplied.slice(1);
    const source = [node.platform, node.architecture, node.name, ...(node.capabilities || [])].join(" ").toLowerCase();
    if (/android|ios|mobile/.test(source)) return "Mobile";
    if (/server|docker|headless|cluster/.test(source)) return "Server";
    return "Desktop";
  };
  const iconOf = type => ({
    Mobile: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="7" y="2" width="10" height="20" rx="2"/><path d="M11 18h2"/></svg>',
    Desktop: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="13" rx="2"/><path d="M8 21h8m-4-4v4"/></svg>',
    Server: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="18" height="8" rx="2"/><rect x="3" y="13" width="18" height="8" rx="2"/><path d="M7 7h.01M7 17h.01M11 7h6m-6 10h6"/></svg>'
  }[type] || '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><circle cx="12" cy="12" r="9"/></svg>');
  const statusOf = node => isActive(node)
    ? (node.current_job_id || node.status === "busy" ? "Ocupado" : "Online")
    : "Offline";
  const seenAt = node => node.last_seen || node.last_heartbeat || null;
  function renderDeviceOverview({ total, online, mobile, desktop, server }) {
    const counts = { mobile: Number(mobile || 0), desktop: Number(desktop || 0), server: Number(server || 0) };
    const totalCount = Number(total || 0);
    const count = document.getElementById("deviceTotalCount");
    const onlineCount = document.getElementById("deviceOnlineCount");
    if (count) count.textContent = totalCount.toLocaleString("pt-BR");
    if (onlineCount) onlineCount.textContent = `${Number(online || 0).toLocaleString("pt-BR")} ${Number(online) === 1 ? "dispositivo online" : "dispositivos online"} agora`;
    const breakdown = counts.mobile + counts.desktop + counts.server;
    for (const type of ["Mobile", "Desktop", "Server"]) {
      const value = counts[type.toLowerCase()];
      const number = document.getElementById(`device${type}Count`);
      const segment = document.getElementById(`deviceMix${type}`);
      if (number) number.textContent = value.toLocaleString("pt-BR");
      if (segment) segment.style.width = `${breakdown ? (value / breakdown * 100) : 0}%`;
    }
    const hint = document.getElementById("deviceInventoryHint");
    if (hint) hint.textContent = `${totalCount} ${totalCount === 1 ? "registro" : "registros"} · Abra para consultar status, hardware e score.`;
  }
  const setNetworkCard = (card, value, status, detail) => {
    if (!card) return;
    const number = card.querySelector(".bignum");
    const badge = card.querySelector(".nodehead span");
    const muted = card.querySelector(".muted");
    if (number) number.textContent = value;
    if (badge) badge.textContent = status;
    if (muted) muted.textContent = detail;
  };
  const emptyRow = (columns, message) =>
    `<tr><td colspan="${columns}" class="muted" style="text-align:center;padding:26px">${clean(message)}</td></tr>`;
  function clearDeviceLists(message = "Carregando dispositivos reais…") {
    const rows = document.getElementById("deviceRows");
    const recommended = document.getElementById("workspaceDeviceRows");
    if (rows) rows.innerHTML = emptyRow(7, message);
    if (recommended) recommended.innerHTML = emptyRow(5, message);
    const scheduler = document.getElementById("scheduler");
    if (scheduler) scheduler.innerHTML = `<option value="0">${clean(message)}</option>`;
    const selectedScore = document.getElementById("selectedScore");
    if (selectedScore) selectedScore.textContent = "—";
    const scoreCard = document.querySelector("#view-workspace .score-card");
    if (scoreCard) {
      const title = scoreCard.querySelector("h3");
      const description = scoreCard.querySelector("p");
      if (title) title.textContent = "Aguardando dados reais";
      if (description) description.textContent = message;
    }
  }
  const deviceRow = node => {
    const score = Number(node.score || 0).toFixed(1);
    const memory = Number(node.memory_mb || 0);
    const ram = memory >= 1024 ? `${(memory / 1024).toFixed(1)} GB RAM` : `${memory} MB RAM`;
    const lastSeen = seenAt(node);
    return `<tr data-real-device="1" data-device-type="${clean(node.type)}" data-online="${isActive(node)}">
      <td>${node.rank}</td><td><div class="devname"><div class="devico ${clean(node.type.toLowerCase())}">${iconOf(node.type)}</div><div>
      <strong>${clean(node.name)}</strong><br><span class="muted">${clean(node.type)} • ${clean(node.platform || "desconhecido")} ${clean(node.architecture || "")}</span>
      </div></div></td><td><span class="status${isActive(node) ? "" : " busy"}">${statusOf(node)}</span></td>
      <td>${Number(node.cpu_threads || 1)} threads • ${ram}</td>
      <td>${lastSeen ? new Date(lastSeen).toLocaleString("pt-BR") : "Não informado"}</td>
      <td>${node.has_gpu ? "GPU detectada" : "CPU"}</td>
      <td><div class="score">${score} <span class="scorebar"><i style="width:${score}%"></i></span></div></td></tr>`;
  };

  function renderPublicStats(stats) {
    const total = Number(stats.total || 0);
    const online = Number(stats.online || 0);
    const average = Number(stats.average_score || 0);
    const overview = document.querySelectorAll("#view-overview .kpi strong");
    if (overview[0]) overview[0].textContent = total;
    if (overview[1]) overview[1].textContent = online;
    if (overview[3]) overview[3].textContent = average.toFixed(1);
    const workspace = document.querySelectorAll("#view-workspace .kpi strong");
    if (workspace[0]) workspace[0].textContent = total;
    if (workspace[1]) workspace[1].textContent = "Entre para consultar";
    if (workspace[2]) workspace[2].textContent = "Entre para consultar";
    if (workspace[3]) workspace[3].textContent = "—";
    renderDeviceOverview({ total, online, mobile: stats.mobile, desktop: stats.desktop, server: stats.server });
    const types = ["mobile", "desktop", "server"].filter(type => Number(stats[type] || 0) > 0).length;
    const networkCards = document.querySelectorAll("#view-network .nodecard");
    setNetworkCard(networkCards[0], "—", "Backend", "Dados institucionais não publicados");
    setNetworkCard(networkCards[1], total, `${online} online`, "Inventário confirmado pelo backend");
    setNetworkCard(networkCards[2], types, "real", "tipos de dispositivo cadastrados");
  }

  function renderNetwork(nodes, jobs = []) {
    const ranked = nodes.map(node => ({ ...node, type: typeOf(node), score: Number(node.score || 0) }))
      .sort((a, b) => b.score - a.score).map((node, index) => ({ ...node, rank: index + 1 }));
    const online = ranked.filter(isActive);
    const gpu = ranked.filter(node => node.has_gpu);
    const running = jobs.filter(job => !["completed", "failed", "cancelled"].includes(String(job.status || "").toLowerCase()));
    const average = ranked.length ? ranked.reduce((total, node) => total + node.score, 0) / ranked.length : 0;
    const threads = online.reduce((total, node) => total + Number(node.cpu_threads || 1), 0);

    const overview = document.querySelectorAll("#view-overview .kpi strong");
    if (overview[0]) overview[0].textContent = ranked.length;
    if (overview[1]) overview[1].textContent = online.length;
    if (overview[2]) overview[2].textContent = running.length;
    if (overview[3]) overview[3].textContent = average.toFixed(1);
    const workspace = document.querySelectorAll("#view-workspace .kpi strong");
    if (workspace[0]) workspace[0].textContent = ranked.length;
    if (workspace[1]) workspace[1].textContent = `${gpu.length} / ${ranked.length}`;
    if (workspace[2]) workspace[2].textContent = threads.toLocaleString("pt-BR");
    if (workspace[3]) workspace[3].textContent = (ranked[0]?.score || 0).toFixed(1);
    const scheduler = document.getElementById("scheduler");
    if (scheduler) {
      const candidates = ranked.filter(isActive);
      scheduler.innerHTML = candidates.length
        ? candidates.map((node, index) => `<option value="${node.score.toFixed(1)}">${index === 0 ? "Auto Scheduler • " : ""}${clean(node.name)} • ${node.score.toFixed(1)}</option>`).join("")
        : '<option value="0">Nenhum dispositivo online</option>';
      const selectedScore = document.getElementById("selectedScore");
      if (selectedScore) selectedScore.textContent = candidates.length ? candidates[0].score.toFixed(1) : "0";
    }
    renderDeviceOverview({
      total: ranked.length, online: online.length,
      mobile: ranked.filter(node => node.type === "Mobile").length,
      desktop: ranked.filter(node => node.type === "Desktop").length,
      server: ranked.filter(node => node.type === "Server").length
    });
    const networkCards = document.querySelectorAll("#view-network .nodecard");
    setNetworkCard(networkCards[0], "—", "Backend", "Dados institucionais não publicados");
    setNetworkCard(networkCards[1], ranked.length, `${online.length} online`, "Inventário confirmado pelo backend");
    setNetworkCard(networkCards[2], threads.toLocaleString("pt-BR"), "real", "threads online confirmadas");

    const rows = document.getElementById("deviceRows");
    if (rows) rows.innerHTML = ranked.length ? ranked.map(deviceRow).join("")
      : '<tr><td colspan="7" class="muted" style="text-align:center;padding:26px">Nenhum dispositivo registrado no backend.</td></tr>';
    const recommended = document.getElementById("workspaceDeviceRows");
    if (recommended) recommended.innerHTML = ranked.length ? ranked.slice(0, 4).map(node => `<tr><td><div class="devname"><div class="devico ${clean(node.type.toLowerCase())}">${iconOf(node.type)}</div><div>
      <strong>${clean(node.name)}</strong><br><span class="muted">${clean(node.type)} • ${clean(node.platform || "")}</span></div></div></td>
      <td><span class="status${isActive(node) ? "" : " busy"}">${statusOf(node)}</span></td><td><span class="tag">${Number(node.cpu_threads || 1)} CPU</span></td>
      <td>Rede LABIO</td><td><div class="score">${node.score.toFixed(1)}</div></td></tr>`).join("")
      : '<tr><td colspan="5" class="muted" style="text-align:center;padding:24px">Nenhum dispositivo disponível.</td></tr>';

    const scoreCard = document.querySelector("#view-workspace .score-card");
    const best = ranked[0];
    if (scoreCard && best) {
      const title = scoreCard.querySelector("h3");
      const description = scoreCard.querySelector("p");
      if (title) title.innerHTML = `${clean(best.name)} <span style="color:#1764ff">${best.score.toFixed(1)}</span>`;
      if (description) description.textContent = `${statusOf(best)} • ${best.cpu_threads || 1} threads • ${best.has_gpu ? "GPU detectada" : "CPU"}. Score calculado pelo backend com capacidade e disponibilidade atuais.`;
    }
  }

  const growthSeries = {
    total: { label: "Dispositivos", color: "#205cf1", tint: "#eff4ff", added: "new" },
    users: { label: "Usuários", color: "#008b78", tint: "#eaf9f5", added: "new_users" },
    mobile: { label: "Smartphones", color: "#0088d2", tint: "#ebf7ff", added: "new_mobile" },
    desktop: { label: "Desktops", color: "#da7518", tint: "#fff5e9", added: "new_desktop" },
    server: { label: "Servidores", color: "#7544dd", tint: "#f5f0ff", added: "new_server" },
    institutions: { label: "Universidades", color: "#ce4674", tint: "#fff0f5", added: "new_institutions" }
  };
  const growthCards = [
    { title: "Rede geral", keys: ["total", "users"], primary: "total", unit: "dispositivos" },
    { title: "Usuários", keys: ["users"], primary: "users", unit: "usuários" },
    { title: "Dispositivos", keys: ["total"], primary: "total", unit: "dispositivos" },
    { title: "Smartphones", keys: ["mobile"], primary: "mobile", unit: "smartphones" },
    { title: "Desktops", keys: ["desktop"], primary: "desktop", unit: "desktops" },
    { title: "Servidores", keys: ["server"], primary: "server", unit: "servidores" },
    { title: "Universidades", keys: ["institutions"], primary: "institutions", unit: "instituições" }
  ];
  const growthDate = value => new Date(`${value}T12:00:00Z`).toLocaleDateString("pt-BR", { day: "2-digit", month: "short", timeZone: "UTC" });
  const growthNumber = value => (Number(value) || 0).toLocaleString("pt-BR");
  let growthData = null;

  function renderGrowth(data) {
    const points = Array.isArray(data.points) ? data.points : [];
    if (!points.length) throw new Error("Histórico vazio");
    const baseline = data.start_totals || {};
    const current = data.current_totals || {};
    const chart = keys => {
      const maxY = Math.max(1, ...keys.flatMap(key => points.map(point => Number(point[key]) || 0)));
      const x = index => 5 + index * 290 / Math.max(1, points.length - 1);
      const y = value => 68 - value / maxY * 55;
      const paths = keys.map(key => {
        const values = points.map(point => Math.max(0, Number(point[key]) || 0));
        const line = values.map((value, index) => `${index ? "L" : "M"}${x(index).toFixed(1)} ${y(value).toFixed(1)}`).join(" ");
        const area = keys.length === 1 ? `<path d="${line} L295 68 L5 68 Z" fill="${growthSeries[key].color}" opacity=".08"/>` : "";
        return `${area}<path d="${line}" fill="none" stroke="${growthSeries[key].color}" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/><circle cx="295" cy="${y(values[values.length - 1]).toFixed(1)}" r="3.5" fill="${growthSeries[key].color}" stroke="#fff" stroke-width="1.5"/>`;
      }).join("");
      return `<svg class="network-growth-chart" viewBox="0 0 300 78" preserveAspectRatio="none" aria-hidden="true"><line x1="5" y1="68" x2="295" y2="68" stroke="#e8eef8"/><line x1="5" y1="40" x2="295" y2="40" stroke="#edf2fa" stroke-dasharray="3 5"/>${paths}</svg>`;
    };
    const range = `${growthDate(points[0].date)} – ${growthDate(points[points.length - 1].date)}`;
    const container = document.getElementById("networkGrowthCards");
    if (!container) return;
    container.innerHTML = growthCards.map((card, index) => {
      const info = growthSeries[card.primary];
      const total = Number(current[card.primary]) || 0;
      const added = Math.max(0, total - (Number(baseline[card.primary]) || 0));
      const detail = card.primary === "total" && card.keys.length > 1 ? `${growthNumber(current.users)} usuários` : card.primary === "institutions" ? "com membros na rede" : "cadastros acumulados";
      const keys = card.keys.length > 1 ? `<span class="network-growth-keys">${card.keys.map(key => `<span class="network-growth-key" style="--growth-color:${growthSeries[key].color}"><i></i>${key === "total" ? "Dispositivos" : growthSeries[key].label}</span>`).join("")}</span>` : `<span>${range}</span>`;
      const unit = total === 1 ? { dispositivos: "dispositivo", usuários: "usuário", smartphones: "smartphone", desktops: "desktop", servidores: "servidor", instituições: "instituição" }[card.unit] : card.unit;
      return `<button type="button" class="network-growth-card" data-growth-card="${index}" style="--growth-color:${info.color};--growth-tint:${info.tint}" aria-label="Abrir gráfico de ${card.title}: ${growthNumber(total)} ${unit}, ${added} ${added === 1 ? "novo" : "novos"} nos últimos 30 dias">
        <div class="network-growth-card-top"><span><i></i>${card.title}</span><small>${detail}</small></div>
        <div class="network-growth-card-value"><strong>${growthNumber(total)}</strong><span class="${added ? "" : "is-flat"}">${added ? `+${growthNumber(added)} em 30 dias` : "Sem novos cadastros"}</span></div>
        ${chart(card.keys)}<div class="network-growth-card-foot">${keys}<span class="network-growth-open">Ampliar ↗</span></div>
      </button>`;
    }).join("");
  }

  function openGrowth(index) {
    const card = growthCards[index];
    const points = Array.isArray(growthData?.points) ? growthData.points : [];
    const dialog = document.getElementById("networkGrowthDialog");
    if (!card || !points.length || !dialog) return;
    const baseline = growthData.start_totals || {};
    const current = growthData.current_totals || {};
    const start = growthDate(points[0].date);
    const end = growthDate(points[points.length - 1].date);
    document.getElementById("networkGrowthDialogTitle").textContent = card.title;
    document.getElementById("networkGrowthDialogSubtitle").textContent = card.primary === "institutions"
      ? "Instituições informadas nos perfis dos pesquisadores; novas vinculações são acompanhadas a partir de agora."
      : `Crescimento acumulado de ${start} a ${end}`;
    const stat = (label, value) => `<div><span>${label}</span><strong>${growthNumber(value)}</strong></div>`;
    const primary = card.primary;
    const added = key => Math.max(0, (Number(current[key]) || 0) - (Number(baseline[key]) || 0));
    const stats = card.keys.length > 1
      ? stat("Dispositivos hoje", current.total) + stat("Usuários hoje", current.users) + stat("Novos dispositivos", added("total")) + stat("Novos usuários", added("users"))
      : stat("Total atual", current[primary]) + stat("No início do período", baseline[primary]) + stat("Novos em 30 dias", added(primary)) + stat("Dias com cadastros", points.filter(point => Number(point[growthSeries[primary].added]) > 0).length);
    document.getElementById("networkGrowthDetailStats").innerHTML = stats;
    const maxValue = Math.max(1, ...card.keys.flatMap(key => points.map(point => Number(point[key]) || 0)));
    const maxY = maxValue <= 5 ? Math.max(2, Math.ceil(maxValue / 2) * 2) : Math.ceil(maxValue / 10) * 10;
    const x = day => 56 + day * 824 / Math.max(1, points.length - 1);
    const y = value => 245 - (Number(value) || 0) / maxY * 205;
    const grid = (maxY <= 6 ? [0, .5, 1] : [0, .25, .5, .75, 1]).map(fraction => {
      const at = y(maxY * fraction).toFixed(1);
      return `<line x1="56" y1="${at}" x2="880" y2="${at}" stroke="#e8eef7" stroke-dasharray="${fraction ? "4 6" : "0"}"/><text x="47" y="${Number(at) + 4}" text-anchor="end">${growthNumber(Math.round(maxY * fraction))}</text>`;
    }).join("");
    const ticks = [...new Set([0, 7, 14, 21, points.length - 1].filter(day => day < points.length))].map(day => `<text x="${x(day).toFixed(1)}" y="278" text-anchor="${day === 0 ? "start" : day === points.length - 1 ? "end" : "middle"}">${growthDate(points[day].date)}</text>`).join("");
    const lines = card.keys.map(key => {
      const info = growthSeries[key];
      const values = points.map(point => Math.max(0, Number(point[key]) || 0));
      const path = values.map((value, day) => `${day ? "L" : "M"}${x(day).toFixed(1)} ${y(value).toFixed(1)}`).join(" ");
      const fill = card.keys.length === 1 ? `<path d="${path} L880 245 L56 245 Z" fill="${info.color}" opacity=".1"/>` : "";
      const targets = values.map((value, day) => `<circle cx="${x(day).toFixed(1)}" cy="${y(value).toFixed(1)}" r="10" fill="transparent"><title>${clean(points[day].date)} · ${clean(info.label)}: ${growthNumber(value)} · +${growthNumber(points[day][info.added])} no dia</title></circle>`).join("");
      return `${fill}<path d="${path}" fill="none" stroke="${info.color}" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/><circle cx="880" cy="${y(values[values.length - 1]).toFixed(1)}" r="6" fill="${info.color}" stroke="#fff" stroke-width="2"/>${targets}`;
    }).join("");
    document.getElementById("networkGrowthDetailPlot").innerHTML = `<svg viewBox="0 0 920 295" role="img" aria-label="Gráfico ampliado de ${card.title}, de ${start} a ${end}">${grid}${lines}${ticks}</svg>`;
    document.getElementById("networkGrowthDetailLegend").innerHTML = card.keys.map(key => `<span style="--growth-color:${growthSeries[key].color}"><i></i>${growthSeries[key].label}</span>`).join("");
    dialog.showModal();
  }

  async function syncGrowth() {
    try {
      const response = await fetch(`${api}/network/growth`, { cache: "no-store" });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      growthData = await response.json();
      renderGrowth(growthData);
    } catch (error) {
      const cards = document.getElementById("networkGrowthCards");
      if (cards) cards.innerHTML = '<p class="muted">Não foi possível carregar os gráficos agora.</p>';
      const note = document.getElementById("networkGrowthNote");
      if (note) note.textContent = "Não foi possível carregar os cadastros históricos agora. Tente atualizar os dados em instantes.";
      console.warn("LABIO network growth:", error);
    }
  }

  async function syncPublic() {
    clearDeviceLists("Carregando dispositivos públicos da rede…");
    try {
      const [statsResponse, nodesResponse] = await Promise.all([
        fetch(`${api}/network/public-stats`),
        fetch(`${api}/network/public-nodes`)
      ]);
      if (statsResponse.ok) renderPublicStats(await statsResponse.json());
      if (!nodesResponse.ok) throw new Error(`Dispositivos públicos HTTP ${nodesResponse.status}`);
      renderNetwork(await nodesResponse.json(), []);
    } catch (error) {
      clearDeviceLists("Não foi possível consultar os dispositivos reais agora.");
      console.warn("LABIO public devices:", error);
    }
  }

  async function sync() {
    const token = localStorage.getItem("labio_access_token");
    if (!token) return syncPublic();
    try {
      const [nodesResponse, jobsResponse] = await Promise.all([
        fetch(`${api}/network/nodes`, { headers: authHeaders() }),
        fetch(`${api}/me/submitted-jobs`, { headers: authHeaders() })
      ]);
      if (!nodesResponse.ok) {
        if (nodesResponse.status === 401) return syncPublic();
        clearDeviceLists("Não foi possível consultar os dispositivos reais agora.");
        throw new Error(`Dispositivos HTTP ${nodesResponse.status}`);
      }
      renderNetwork(await nodesResponse.json(), jobsResponse.ok ? await jobsResponse.json() : []);
    } catch (error) {
      if (!/Dispositivos HTTP/.test(error.message)) clearDeviceLists("Não foi possível consultar os dispositivos reais agora.");
      console.warn("LABIO real devices:", error);
    }
  }

  const oldForm = document.getElementById("nodeForm");
  if (oldForm) {
    const form = oldForm.cloneNode(true);
    oldForm.replaceWith(form);
    form.querySelector("#closeNode")?.addEventListener("click", () => document.getElementById("nodeDialog")?.close());
    form.querySelector("#cancelNode")?.addEventListener("click", () => document.getElementById("nodeDialog")?.close());
    const submit = form.querySelector('[type="submit"]');
    if (submit) submit.textContent = "Vincular dispositivo";
    form.addEventListener("submit", async event => {
      event.preventDefault();
      const data = new FormData(form);
      const selectedType = String(data.get("type") || "Desktop");
      const platform = String(data.get("platform") || "Linux").toLowerCase();
      const cpu = Math.max(1, parseInt(String(data.get("cpu") || "1"), 10) || 1);
      const rawRam = String(data.get("ram") || "0");
      const ram = (parseFloat(rawRam.replace(",", ".")) || 0) * (/gb/i.test(rawRam) ? 1024 : 1);
      if (submit) { submit.disabled = true; submit.textContent = "Vinculando…"; }
      try {
        const response = await fetch(`${api}/nodes/register`, {
          method: "POST",
          headers: { "Content-Type": "application/json", ...authHeaders() },
          body: JSON.stringify({
            name: data.get("name"), platform,
            architecture: selectedType.includes("Mobile") ? "arm64" : (navigator.platform || "unknown"),
            cpu_threads: cpu, memory_mb: Math.round(ram)
          })
        });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        form.reset();
        document.getElementById("nodeDialog")?.close();
        await sync();
        window.go?.("devices");
        window.toast?.("Dispositivo vinculado ao backend LABIO.");
      } catch (error) {
        window.toast?.(`Não foi possível vincular: ${error.message}`);
      } finally {
        if (submit) { submit.disabled = false; submit.textContent = "Vincular dispositivo"; }
      }
    });
  }

  const oldRefresh = document.getElementById("refreshScores");
  if (oldRefresh) {
    const refresh = oldRefresh.cloneNode(true);
    oldRefresh.replaceWith(refresh);
    refresh.addEventListener("click", async () => {
      refresh.disabled = true;
      refresh.textContent = "Atualizando…";
      await sync();
      await syncGrowth();
      await window.LABIO_LOAD_MY_SERVERS?.();
      refresh.disabled = false;
      refresh.textContent = "Atualizar scores";
      window.toast?.("Dados atualizados a partir do backend.");
    });
  }

  window.LABIO_SYNC_REAL_DEVICES = sync;
  window.LABIO_SYNC_NETWORK_GROWTH = syncGrowth;
  document.getElementById("networkGrowthCards")?.addEventListener("click", event => {
    const button = event.target.closest("[data-growth-card]");
    if (button) openGrowth(Number(button.dataset.growthCard));
  });
  document.getElementById("networkGrowthDialogClose")?.addEventListener("click", () => document.getElementById("networkGrowthDialog")?.close());
  clearDeviceLists();
  sync();
  syncGrowth();
  setInterval(() => { if (document.visibilityState === "visible") sync(); }, 60000);
})();
