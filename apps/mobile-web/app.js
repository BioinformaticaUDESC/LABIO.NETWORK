const state = { route:'home', nodeOn:true, jobTab:'ativos' };
const view = document.querySelector('#view');
const navButtons=[...document.querySelectorAll('.nav-item')];
const drawer=document.querySelector('#drawer');

const icons={dock:'⌬',genome:'⌁',align:'≋',tree:'⌘'};

function header(title, subtitle, eyebrow='LABIO Mobile'){
  return `<div class="eyebrow">${eyebrow}</div><h1 class="title">${title}</h1><p class="subtitle">${subtitle}</p>`;
}
function jobCard({icon='dock',name,id,status='Em execução',reward='18,4',progress=67,meta='Docking molecular'}){
  const color=status==='Concluído'?'online':status==='Falhou'?'red':status==='Aguardando'?'orange':'blue';
  return `<div class="card flat"><div class="job"><div class="job-icon">${icons[icon]}</div><div><h3>${name}</h3><p>${id}</p><div class="job-meta"><span class="pill ${color}">${status}</span><span class="small muted">${meta}</span></div></div><div class="reward">+${reward}</div></div>${progress!==null?`<div style="margin-top:15px"><div class="row small"><span class="muted">Progresso</span><strong>${progress}%</strong></div><div class="progress" style="margin-top:7px"><i style="width:${progress}%"></i></div></div>`:''}</div>`;
}

function home(){return `${header('Olá, Lucas!','Seu dispositivo está contribuindo com a rede científica.')}
<div class="card dark"><div class="row"><div><span class="pill online">NÓ ATIVO</span><div style="height:10px"></div><div class="metric">Online</div><div class="muted small">Moto Edge+ • Snapdragon 865</div></div><div class="node-switch ${state.nodeOn?'on':''}" id="nodeSwitch"><i></i></div></div>
<div style="margin-top:18px" class="grid2"><div><div class="small muted">CPU</div><strong>74%</strong></div><div><div class="small muted">Temperatura</div><strong>48 °C</strong></div></div></div>
<div class="card mint"><div class="row"><div><div class="small muted">SALDO DISPONÍVEL</div><div class="metric">1.248,75 <span>LABIO Credits</span></div></div><div class="job-icon">◉</div></div><div class="row" style="margin-top:12px"><span class="small muted">Hoje</span><strong style="color:#16a875">+24,75 créditos</strong></div></div>
<div class="section-head"><h2>Atividade atual</h2><button class="link" data-route="jobs">Ver Jobs</button></div>
<div class="card"><div class="job"><div class="job-icon">⌬</div><div><h3>Docking Molecular</h3><p>JOB #LAB-42817</p></div><span class="pill blue">Executando</span></div><div style="margin-top:16px"><div class="row small"><span class="muted">Progresso</span><strong>67%</strong></div><div class="progress" style="margin-top:8px"><i style="width:67%"></i></div><div class="row small" style="margin-top:8px"><span class="muted">Tempo restante</span><strong>~12 min</strong></div></div></div>
<div class="card mint"><strong>Convide pesquisadores para a rede</strong><p class="small muted">Cada novo nó aumenta a capacidade computacional disponível para a comunidade.</p><button class="btn secondary">Compartilhar convite</button></div>`}

function jobs(){
 const ativos=[
 {icon:'dock',name:'Docking Molecular',id:'JOB #LAB-42817',status:'Em execução',reward:'18,4',progress:67,meta:'Vina • CPU'},
 {icon:'genome',name:'Montagem de Genoma',id:'JOB #LAB-42816',status:'Aguardando',reward:'32,1',progress:0,meta:'SPAdes • fila'},
 {icon:'align',name:'Alinhamento de Sequências',id:'JOB #LAB-42815',status:'Aguardando',reward:'8,7',progress:0,meta:'Minimap2 • fila'}];
 const hist=[
 {icon:'dock',name:'Docking Molecular',id:'JOB #LAB-42798',status:'Concluído',reward:'18,4',progress:null,meta:'Hoje • 14:32'},
 {icon:'tree',name:'Análise Filogenética',id:'JOB #LAB-42766',status:'Concluído',reward:'12,2',progress:null,meta:'Ontem • 09:15'},
 {icon:'genome',name:'Montagem de Genoma',id:'JOB #LAB-42731',status:'Falhou',reward:'0,0',progress:null,meta:'05/08 • memória insuficiente'}];
 const list=state.jobTab==='ativos'?ativos:hist;
 return `${header('Meus Jobs','Acompanhe tarefas recebidas, em execução e concluídas.')}
 <div class="tabs"><button class="${state.jobTab==='ativos'?'active':''}" data-jobtab="ativos">Ativos</button><button class="${state.jobTab==='historico'?'active':''}" data-jobtab="historico">Histórico</button></div>
 ${list.map(jobCard).join('')}
 <div class="card mint"><strong>Como os Jobs são escolhidos?</strong><p class="small muted">O scheduler considera CPU, memória, temperatura, bateria, rede e o runtime científico disponível no seu dispositivo.</p></div>`;
}

function node(){return `${header('Meu Nó','Controle quanto do seu dispositivo o LABIO pode utilizar.')}
<div class="card"><div class="row"><div><span class="pill online">NÓ ATIVO</span><h2 style="margin:12px 0 3px">Moto Edge+ 2020</h2><div class="small muted">ID: NODE-9C72A1 • Android ARM64</div></div><div class="node-switch ${state.nodeOn?'on':''}" id="nodeSwitch"><i></i></div></div></div>
<div class="grid2"><div class="stat"><div class="small muted">CPU em uso</div><strong>74%</strong><div class="progress" style="margin-top:8px"><i style="width:74%"></i></div></div><div class="stat"><div class="small muted">Temperatura</div><strong>48 °C</strong><div class="progress orange" style="margin-top:8px"><i style="width:56%"></i></div></div></div>
<div class="card"><div class="section-head" style="margin:0 0 6px"><h2>Recursos</h2></div><div class="list"><div class="list-item"><span class="muted">Processador</span><strong>Snapdragon 865</strong></div><div class="list-item"><span class="muted">CPU disponível</span><strong>6 / 8 cores</strong></div><div class="list-item"><span class="muted">Memória para Jobs</span><strong>4,0 GB</strong></div><div class="list-item"><span class="muted">Armazenamento</span><strong>20 GB</strong></div><div class="list-item"><span class="muted">Rede</span><strong>Wi‑Fi</strong></div></div></div>
<div class="card mint"><div class="section-head" style="margin:0 0 8px"><h2>Limites de execução</h2></div><div class="list"><div class="list-item"><span>Somente no Wi‑Fi</span><span class="pill online">Ativo</span></div><div class="list-item"><span>Somente carregando</span><span class="pill online">Ativo</span></div><div class="list-item"><span>Bateria mínima</span><strong>40%</strong></div><div class="list-item"><span>Temperatura máxima</span><strong>50 °C</strong></div></div></div>`}

function credits(){return `${header('Meus Créditos','Use a capacidade que você ajudou a construir na plataforma LABIO.NETWORK.')}
<div class="card dark"><div class="small muted">SALDO ATUAL</div><div class="metric">1.248,75 <span style="color:#afbdcf">LABIO CREDITS</span></div><div class="grid2" style="margin-top:18px"><div><div class="small muted">Total ganho</div><strong style="color:#5be0b6">+2.847,30</strong></div><div><div class="small muted">Total utilizado</div><strong>−1.598,55</strong></div></div></div>
<div class="card"><div class="section-head" style="margin:0 0 8px"><h2>Últimos 7 dias</h2><span class="pill online">+124,8</span></div><div class="spark"><svg viewBox="0 0 300 60"><path d="M0 50 C40 42,50 45,80 30 S130 42,150 24 S190 34,215 18 S250 28,300 5" fill="none" stroke="#12b9ac" stroke-width="4" stroke-linecap="round"/><path d="M0 50 C40 42,50 45,80 30 S130 42,150 24 S190 34,215 18 S250 28,300 5 L300 60 L0 60Z" fill="rgba(18,185,172,.08)"/></svg></div></div>
<div class="section-head"><h2>Transações recentes</h2><button class="link">Ver todas</button></div><div class="card"><div class="list"><div class="list-item"><div class="left"><div class="list-icon">⌬</div><div><strong>Docking Molecular</strong><div class="small muted">Hoje • 14:32</div></div></div><strong style="color:#16a875">+18,4</strong></div><div class="list-item"><div class="left"><div class="list-icon">⌁</div><div><strong>Montagem de Genoma</strong><div class="small muted">Ontem • 09:15</div></div></div><strong style="color:#16a875">+32,1</strong></div><div class="list-item"><div class="left"><div class="list-icon">↗</div><div><strong>Uso na plataforma</strong><div class="small muted">Projeto #P-1832</div></div></div><strong style="color:#e15864">−75,0</strong></div></div></div>`}

function settings(){return `${header('Ajustes','Conta, preferências e comportamento do nó.')}
<div class="card"><div class="section-head" style="margin:0 0 6px"><h2>Conta</h2></div><div class="list"><div class="list-item"><div class="left"><div class="list-icon">◉</div><div><strong>Lucas</strong><div class="small muted">compute@labio.network</div></div></div><span class="chev">›</span></div><div class="list-item"><div class="left"><div class="list-icon">⌂</div><span>LABIO.NETWORK</span></div><span class="chev">›</span></div><div class="list-item"><div class="left"><div class="list-icon">▣</div><span>Segurança</span></div><span class="chev">›</span></div></div></div>
<div class="card"><div class="section-head" style="margin:0 0 6px"><h2>Preferências</h2></div><div class="list"><div class="list-item"><span>Notificações</span><span class="pill online">Ativas</span></div><div class="list-item"><span>Economia de bateria</span><span class="pill online">Ativa</span></div><div class="list-item"><span>Aparência</span><strong>Sistema</strong></div><div class="list-item"><span>Idioma</span><strong>Português</strong></div></div></div>
<div class="card"><div class="section-head" style="margin:0 0 6px"><h2>Sobre</h2></div><div class="list"><div class="list-item"><span>Versão</span><strong>0.1.0 MVP</strong></div><div class="list-item"><span>Runtime científico</span><strong>ARM64</strong></div><div class="list-item"><span>Servidor</span><strong>labio.network</strong></div></div></div><button class="btn danger">Sair da conta</button>`}

const routes={home,jobs,node,credits,settings};
function render(){view.innerHTML=routes[state.route]();navButtons.forEach(b=>b.classList.toggle('active',b.dataset.route===state.route));window.scrollTo({top:0,behavior:'smooth'});bindDynamic()}
function go(route){if(!routes[route])return;state.route=route;location.hash=route;drawer.classList.remove('open');render()}
function bindDynamic(){
 document.querySelectorAll('[data-route]').forEach(b=>b.addEventListener('click',()=>go(b.dataset.route)));
 document.querySelectorAll('[data-jobtab]').forEach(b=>b.addEventListener('click',()=>{state.jobTab=b.dataset.jobtab;render()}));
 const sw=document.querySelector('#nodeSwitch'); if(sw)sw.addEventListener('click',()=>{state.nodeOn=!state.nodeOn;render()});
}
navButtons.forEach(b=>b.addEventListener('click',()=>go(b.dataset.route)));
document.querySelector('#menuBtn').addEventListener('click',()=>drawer.classList.add('open'));
document.querySelector('#closeDrawer').addEventListener('click',()=>drawer.classList.remove('open'));
drawer.addEventListener('click',e=>{if(e.target===drawer)drawer.classList.remove('open')});
document.querySelectorAll('.drawer [data-route]').forEach(b=>b.addEventListener('click',()=>go(b.dataset.route)));
window.addEventListener('hashchange',()=>{const r=location.hash.slice(1);if(routes[r]){state.route=r;render()}});
const initial=location.hash.slice(1);if(routes[initial])state.route=initial;render();
if('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(()=>{});
