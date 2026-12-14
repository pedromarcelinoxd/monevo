'use strict';
/* =====================================================================
   ui.js – componentes de interface próprios (nada com aparência nativa):
   caixa de confirmação, menu suspenso, calendário e painel de informações.
   Carregado ANTES do app.js. Usa helpers do app.js (pad, today, esc) só em tempo de execução.
   ===================================================================== */
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const byId = (id) => document.getElementById(id);

/* ---------- Ícones (SVG de traço único, 24×24, mesmo peso em todo o app) ---------- */
const ICONS = {
  home: '<path d="M3 10.5 12 3l9 7.5"/><path d="M5 9.5V20h5v-6h4v6h5V9.5"/>',
  calendar: '<rect x="3" y="4.5" width="18" height="16" rx="2"/><path d="M3 9.5h18M8 2.5v4M16 2.5v4"/>',
  tasks: '<rect x="3" y="3" width="18" height="18" rx="3"/><path d="m8 12 3 3 5-6"/>',
  folder: '<path d="M3 6.5A1.5 1.5 0 0 1 4.5 5H9l2 2.5h8.5A1.5 1.5 0 0 1 21 9v9.5a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 18.5Z"/>',
  note: '<path d="M14 3H6.5A1.5 1.5 0 0 0 5 4.5v15A1.5 1.5 0 0 0 6.5 21h11a1.5 1.5 0 0 0 1.5-1.5V8Z"/><path d="M14 3v5h5M8.5 13h7M8.5 16.5h5"/>',
  dashboard: '<rect x="3" y="3" width="7.5" height="9" rx="1.5"/><rect x="13.5" y="3" width="7.5" height="5" rx="1.5"/><rect x="13.5" y="11" width="7.5" height="10" rx="1.5"/><rect x="3" y="15" width="7.5" height="6" rx="1.5"/>',
  swap: '<path d="M4 8h14l-4-4M20 16H6l4 4"/>',
  receipt: '<path d="M5 3h14v18l-2.5-1.5L14 21l-2-1.5-2 1.5-2.5-1.5L5 21Z"/><path d="M9 8h6M9 12h6M9 16h3"/>',
  repeat: '<path d="M4 11V9a3 3 0 0 1 3-3h13l-3-3M20 13v2a3 3 0 0 1-3 3H4l3 3"/>',
  card: '<rect x="2.5" y="5" width="19" height="14" rx="2"/><path d="M2.5 10h19M6.5 15h4"/>',
  pie: '<path d="M12 3a9 9 0 1 0 9 9h-9Z"/><path d="M15 3.5A9 9 0 0 1 20.5 9H15Z"/>',
  target: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.2"/>',
  trend: '<path d="m3 17 6-6 4 4 8-8"/><path d="M15 7h6v6"/>',
  report: '<path d="M4 20V4M4 20h16"/><path d="M8.5 16v-4M13 16V8M17.5 16v-6"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.6 1.6 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.6 1.6 0 0 0-1.8-.3 1.6 1.6 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.6 1.6 0 0 0-1-1.5 1.6 1.6 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.6 1.6 0 0 0 .3-1.8 1.6 1.6 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.6 1.6 0 0 0 1.5-1 1.6 1.6 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.6 1.6 0 0 0 1.8.3H9a1.6 1.6 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.6 1.6 0 0 0 1 1.5 1.6 1.6 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.6 1.6 0 0 0-.3 1.8V9a1.6 1.6 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.6 1.6 0 0 0-1.5 1Z"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
  bell: '<path d="M6 8a6 6 0 1 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.9 1.9 0 0 0 3.4 0"/>',
  eye: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/>',
  eyeoff: '<path d="M10.6 5.1A10 10 0 0 1 12 5c6.5 0 10 7 10 7a17 17 0 0 1-2.2 3.2M6.6 6.6A17 17 0 0 0 2 12s3.5 7 10 7a9.7 9.7 0 0 0 5.4-1.6M9.9 9.9a3 3 0 0 0 4.2 4.2M3 3l18 18"/>',
  left: '<path d="m15 18-6-6 6-6"/>',
  right: '<path d="m9 18 6-6-6-6"/>',
  down: '<path d="m6 9 6 6 6-6"/>',
  minus: '<path d="M5 12h14"/>',
  piggy: '<path d="M11 17h3v2a1 1 0 0 0 1 1h2a1 1 0 0 0 1-1v-3a3.16 3.16 0 0 0 2-2h1a1 1 0 0 0 1-1v-2a1 1 0 0 0-1-1h-1a5 5 0 0 0-2-4V3a4 4 0 0 0-3.2 1.6l-.3.4H11a6 6 0 0 0-6 6v1a5 5 0 0 0 2 4v3a1 1 0 0 0 1 1h2a1 1 0 0 0 1-1z"/><path d="M16 10h.01"/><path d="M2 8v1a2 2 0 0 0 2 2h1"/>',
  x: '<path d="M18 6 6 18M6 6l12 12"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  copy: '<rect x="8" y="8" width="13" height="13" rx="2"/><path d="M16 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h3"/>',
  edit: '<path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16Z"/><path d="m13.5 6.5 4 4"/>',
  trash: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>',
  menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
  more: '<circle cx="5" cy="12" r="1.3"/><circle cx="12" cy="12" r="1.3"/><circle cx="19" cy="12" r="1.3"/>',
  download: '<path d="M12 3v12M7 10l5 5 5-5M4 21h16"/>',
  upload: '<path d="M12 15V3M7 8l5-5 5 5M4 21h16"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  moon: '<path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5Z"/>',
  alert: '<path d="M10.3 3.9 2.4 17.5A2 2 0 0 0 4.1 20.5h15.8a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z"/><path d="M12 9v4M12 17h.01"/>',
  pin: '<path d="M12 17v5M9 3h6l-1 6 4 4H6l4-4Z"/>',
  history: '<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5M12 7v5l3 2"/>',
  star: '<path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1 6.2-5.5-2.9-5.5 2.9 1-6.2L3 9.6l6.2-.9Z"/>',
  sparkle: '<path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5 18 18M6 18l2.5-2.5M15.5 8.5 18 6"/>',
  wallet: '<path d="M19 7V5.5A1.5 1.5 0 0 0 17.5 4h-12A2.5 2.5 0 0 0 3 6.5v11A2.5 2.5 0 0 0 5.5 20h14a1.5 1.5 0 0 0 1.5-1.5v-10A1.5 1.5 0 0 0 19.5 7H5.5A2.5 2.5 0 0 1 3 4.5"/><path d="M16.5 13.5h.01"/>',
};
/** Devolve o SVG de um ícone (decorativo: aria-hidden). */
const icon = (n, cls = '') => `<svg class="ic ${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[n] || ''}</svg>`;
/** Botão só com ícone (nome acessível em aria-label e title). */
const ib = (name, label, attrs = '', cls = '') => `<button type="button" class="ib ${cls}" aria-label="${label}" title="${label}" ${attrs}>${icon(name)}</button>`;

/** Caixa de confirmação estilizada. Retorna Promise<boolean> (substitui window.confirm). */
function ask(msg, ok = 'Confirmar') {
  return new Promise((res) => {
    const d = document.createElement('dialog'); d.className = 'sm';
    d.innerHTML = '<h3></h3><div class="actions"><button type="button" class="btn ghost" data-v="0">Cancelar</button><button type="button" class="btn" data-v="1"></button></div>';
    d.querySelector('h3').textContent = msg; d.querySelector('[data-v="1"]').textContent = ok;
    d.addEventListener('click', (e) => { if (e.target.dataset.v) d.close(e.target.dataset.v); });
    d.addEventListener('close', () => { res(d.returnValue === '1'); d.remove(); });
    document.body.append(d); d.showModal(); d.querySelector('[data-v="1"]').focus();
  });
}

/** Painel de informações (histórico etc.). */
function showInfo(title, html) {
  let d = byId('info');
  if (!d) {
    d = document.createElement('dialog'); d.id = 'info'; d.className = 'wide';
    d.innerHTML = '<div class="hd"><h3></h3><button type="button" class="mini" data-close>Fechar</button></div><div class="body"></div>';
    d.addEventListener('click', (e) => e.target.hasAttribute('data-close') && d.close());
    document.body.append(d);
  }
  d.querySelector('h3').textContent = title; d.querySelector('.body').innerHTML = html;
  if (!d.open) d.showModal();
}

/* ---------- Popovers (menu e calendário ficam na "top layer", acima dos modais) ---------- */
function mkPop(id) { let el = byId(id); if (!el) { el = document.createElement('div'); el.id = id; el.popover = 'manual'; } return el; }
function closePops() { ['menu', 'cal'].forEach((id) => { const p = byId(id); if (p?.matches(':popover-open')) { p.hidePopover(); p._for?.setAttribute('aria-expanded', 'false'); } }); }
function place(el, btn) {
  closePops(); (btn.closest('dialog') || document.body).append(el); // dentro do modal para não ficar inerte
  el.style.minWidth = btn.offsetWidth + 'px'; el.showPopover();
  const r = btn.getBoundingClientRect(), h = el.offsetHeight;
  el.style.left = Math.max(8, Math.min(r.left, innerWidth - el.offsetWidth - 8)) + 'px';
  el.style.top = (r.bottom + h + 10 > innerHeight && r.top > h + 10 ? r.top - h - 6 : r.bottom + 6) + 'px';
  el._for = btn; btn.setAttribute('aria-expanded', 'true');
}
const isOpen = (el, btn) => el?.matches(':popover-open') && el._for === btn;
const fire = (el) => ['input', 'change'].forEach((t) => el.dispatchEvent(new Event(t, { bubbles: true })));
/** Faz o .value programático também atualizar o rótulo visível. */
function hookValue(el, proto, sync) {
  const d = Object.getOwnPropertyDescriptor(proto, 'value');
  Object.defineProperty(el, 'value', { get() { return d.get.call(this); }, set(v) { d.set.call(this, v); sync(); }, configurable: true });
}

/* ---------- Menu suspenso (substitui <select> nativo) ---------- */
function ddEnhance(sel) {
  sel.dataset.dd = '1'; sel.hidden = true;
  const btn = document.createElement('button'); btn.type = 'button'; btn.className = 'dd'; btn.setAttribute('aria-haspopup', 'listbox'); btn.setAttribute('aria-expanded', 'false');
  btn.innerHTML = '<span></span>'; sel.after(btn);
  const sync = () => (btn.firstChild.textContent = sel.selectedOptions[0]?.text ?? '');
  hookValue(sel, HTMLSelectElement.prototype, sync); sync();
  new MutationObserver(sync).observe(sel, { childList: true });
  btn.onclick = () => {
    const menu = mkPop('menu'); if (isOpen(menu, btn)) return closePops();
    menu.setAttribute('role', 'listbox');
    menu.innerHTML = [...sel.options].map((o, i) => `<button type="button" role="option" data-i="${i}" ${o.selected ? 'aria-selected="true"' : ''}></button>`).join('');
    [...menu.children].forEach((b, i) => (b.textContent = sel.options[i].text));
    menu.onclick = (e) => { const i = e.target.dataset.i; if (i == null) return; sel.selectedIndex = +i; sync(); fire(sel); closePops(); btn.focus(); };
    menu.onkeydown = (e) => { const bs = [...menu.children], k = bs.indexOf(document.activeElement); if (e.key === 'ArrowDown') bs[Math.min(k + 1, bs.length - 1)].focus(); else if (e.key === 'ArrowUp') bs[Math.max(k - 1, 0)].focus(); else return; e.preventDefault(); };
    place(menu, btn); (menu.querySelector('[aria-selected]') || menu.firstChild)?.focus();
  };
}

/* ---------- Calendário (substitui <input type="date|month"> nativo) ---------- */
/** Primeira letra maiúscula (sem afetar "de" no meio do texto). */
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const MESES = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
let cs = null; // estado do calendário aberto
function drawCal() {
  const cal = mkPop('cal'), { inp, mode, y, m } = cs, v = inp.value, t = today();
  let body;
  if (mode === 'month') body = MESES.map((n, i) => { const k = `${y}-${pad(i + 1)}`; return `<button type="button" data-pick="${k}" class="${k === v ? 'sel' : ''}${k === t.slice(0, 7) ? ' now' : ''}">${n}</button>`; }).join('');
  else {
    const first = new Date(y, m, 1).getDay(), days = new Date(y, m + 1, 0).getDate();
    body = ['D', 'S', 'T', 'Q', 'Q', 'S', 'S'].map((x) => `<b>${x}</b>`).join('') + '<span></span>'.repeat(first) +
      Array.from({ length: days }, (_, i) => { const k = `${y}-${pad(m + 1)}-${pad(i + 1)}`; return `<button type="button" data-pick="${k}" class="${k === v ? 'sel' : ''}${k === t ? ' now' : ''}">${i + 1}</button>`; }).join('');
  }
  const title = mode === 'month' ? y : cap(new Date(y, m, 1).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' }));
  cal.innerHTML = `<div class="cal-h"><button type="button" data-nav="-1" aria-label="Anterior">${icon('left')}</button><strong>${title}</strong><button type="button" data-nav="1" aria-label="Próximo">${icon('right')}</button></div>
    <div class="cg ${mode}">${body}</div><div class="cal-f"><button type="button" data-pick="${mode === 'month' ? t.slice(0, 7) : t}">Hoje</button><button type="button" data-pick="">Limpar</button></div>`;
  cal.onclick = (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.nav) { const n = +b.dataset.nav; if (mode === 'month') cs.y += n; else { cs.m += n; if (cs.m > 11) { cs.m = 0; cs.y++; } if (cs.m < 0) { cs.m = 11; cs.y--; } } drawCal(); }
    else if (b.dataset.pick != null) { inp.value = b.dataset.pick; fire(inp); closePops(); cs.btn.focus(); }
  };
}
function dpEnhance(inp) {
  const mode = inp.type; inp.dataset.dp = mode; inp.type = 'hidden';
  const btn = document.createElement('button'); btn.type = 'button'; btn.className = 'dd dp'; btn.setAttribute('aria-haspopup', 'dialog'); btn.setAttribute('aria-expanded', 'false'); inp.after(btn);
  const fmt = (v) => (!v ? 'Selecionar…' : mode === 'month' ? cap(new Date(v + '-01T12:00').toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' })) : v.split('-').reverse().join('/'));
  const sync = () => (btn.textContent = fmt(inp.value));
  hookValue(inp, HTMLInputElement.prototype, sync); sync();
  btn.onclick = () => {
    const cal = mkPop('cal'); if (isOpen(cal, btn)) return closePops();
    const v = inp.value, now = new Date();
    cs = { inp, btn, mode, y: +(v.slice(0, 4) || now.getFullYear()), m: +(v.slice(5, 7) || now.getMonth() + 1) - 1 };
    drawCal(); place(cal, btn);
  };
}

function enhanceAll() {
  $$('select:not([data-dd])').forEach(ddEnhance);
  $$('input[type=date]:not([data-dp]),input[type=month]:not([data-dp])').forEach(dpEnhance);
}
document.addEventListener('DOMContentLoaded', () => {
  enhanceAll(); new MutationObserver(enhanceAll).observe(document.body, { childList: true, subtree: true });
  document.addEventListener('click', (e) => { if (!e.target.closest('#menu,#cal,.dd')) closePops(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && ['menu', 'cal'].some((id) => byId(id)?.matches(':popover-open'))) { e.preventDefault(); e.stopPropagation(); closePops(); } }, true);
  addEventListener('resize', closePops);
});
