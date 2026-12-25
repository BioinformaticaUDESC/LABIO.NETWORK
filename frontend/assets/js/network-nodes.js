(() => {
  "use strict";
  const root = document.querySelector("[data-public-network]");
  if (!root) return;
  const api = "https://api.labio.network";
  const clean = value => String(value ?? "").replace(/[&<>"']/g, char => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[char]));
  const number = value => new Intl.NumberFormat("pt-BR").format(Number(value || 0));
  const isActive = node => ["online","busy","running"].includes(String(node.status || "").toLowerCase());
  const typeOf = node => {
    if (node.device_type) return String(node.device_type);
    const source = [node.platform,node.architecture,node.name,...(node.capabilities || [])].join(" ").toLowerCase();
    if (/android|ios|mobile/.test(source)) return "Mobile";
    if (/server|docker|headless|cluster/.test(source)) return "Server";
    return "Desktop";
  };
  function setStat(name, value){root.querySelectorAll(`[data-stat="${name}"]`).forEach(el => el.textContent = number(value));}
  function renderNodes(nodes){
    const list = root.querySelector("[data-node-list]");
    if (!list) return;
    if (!nodes.length){list.innerHTML = '<div class="node-empty">Nenhum nó público disponível neste momento.</div>';return;}
    list.innerHTML = nodes.slice(0,12).map(node => {
      const status = isActive(node) ? (String(node.status).toLowerCase() === "busy" ? "Em uso" : "Online") : "Offline";
      const statusClass = isActive(node) ? String(node.status).toLowerCase() : "offline";
      return `<article class="public-node"><div><b>${clean(node.name || "Dispositivo da rede")}</b><small>${clean(node.architecture || "Nó LABIO")}</small></div><span class="node-type">${clean(typeOf(node))}</span><span class="node-platform">${clean(node.platform || "Plataforma não informada")}</span><span class="node-status ${clean(statusClass)}">${status}</span></article>`;
    }).join("");
  }
  async function refresh(){
    try{
      const [statsResponse,nodesResponse] = await Promise.all([fetch(`${api}/network/public-stats`,{cache:"no-store"}),fetch(`${api}/network/public-nodes`,{cache:"no-store"})]);
      if(!statsResponse.ok || !nodesResponse.ok) throw new Error("unavailable");
      const stats = await statsResponse.json();
      const nodes = await nodesResponse.json();
      ["total","mobile","desktop","server"].forEach(key => setStat(key,stats[key]));
      renderNodes(Array.isArray(nodes) ? nodes : []);
    }catch(_){
      const list = root.querySelector("[data-node-list]");
      if(list) list.innerHTML = '<div class="node-empty">A rede não respondeu agora. Tentaremos novamente.</div>';
    }
  }
  refresh();
  setInterval(() => {if(document.visibilityState === "visible") refresh();},60000);
})();
