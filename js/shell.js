'use strict';
/* =====================================================================
   shell.js – a "moldura" do app (carregado depois dos módulos de conteúdo)
   1 Ícones dos botões · 2 Gaveta do menu no celular · 3 Menus flutuantes ("+ Novo" e alertas)
   4 Busca rápida (Ctrl K) · 5 Configurações · 6 Mês de referência, filtros e atalhos
   ===================================================================== */

/* ---------- 1. ÍCONES: todo elemento com data-icon ganha o SVG correspondente ---------- */
function hydrateIcons(root = document) {
  root.querySelectorAll('[data-icon]:not([data-iconed])').forEach((el) => { el.dataset.iconed = '1'; el.insertAdjacentHTML('afterbegin', icon(el.dataset.icon)); });
}

/* ---------- 2. GAVETA DO MENU (celular) ---------- */
const isNarrow = () => matchMedia('(max-width: 860px)').matches;
function drawer(open) {
  const side = byId('side'); side.classList.toggle('open', open); byId('scrim').hidden = !open;
  if (open) (side.querySelector('#nav .on') || side.querySelector('#nav button')).focus(); else if (isNarrow()) byId('menu-btn').focus({ preventScroll: true });
}

/* ---------- 3. MENUS FLUTUANTES ---------- */
let popFor = null;
function closeFloat() { ['newmenu', 'notif'].forEach((id) => { const p = byId(id); if (p?.matches(':popover-open')) p.hidePopover(); }); popFor?.setAttribute('aria-expanded', 'false'); popFor = null; }
/** Abre um menu flutuante alinhado ao botão (abaixo dele, ou acima quando não cabe). */
function openFloat(id, btn, html) {
  const was = byId(id)?.matches(':popover-open') && popFor === btn; closeFloat(); closePops(); if (was) return null;
  let el = byId(id); if (!el) { el = document.createElement('div'); el.id = id; el.className = 'pop'; el.popover = 'manual'; document.body.append(el); }
  el.innerHTML = html; el.showPopover();
  const r = btn.getBoundingClientRect(), w = el.offsetWidth, h = el.offsetHeight;
  el.style.left = Math.max(8, Math.min(r.right - w, innerWidth - w - 8)) + 'px';
  el.style.top = (r.bottom + h + 8 > innerHeight && r.top > h + 8 ? r.top - h - 6 : r.bottom + 6) + 'px';
  popFor = btn; btn.setAttribute('aria-expanded', 'true'); return el;
}
const NEW_ITEMS = [
  ['Lançamento', 'swap', 'N', () => editTransaction()], ['Tarefa', 'tasks', '', () => editTask()], ['Compromisso', 'calendar', '', () => editEvent()],
  ['Nota', 'note', '', () => editNote()], ['Parcela ou assinatura', 'repeat', '', () => editRecurring()], ['Meta de economia', 'target', '', () => editGoal()], ['Cofrinho', 'piggy', '', () => editPiggy()],
];
function openNewMenu(btn) {
  const el = openFloat('newmenu', btn, NEW_ITEMS.map(([n, ic, k], i) => `<button type="button" class="pop-item" role="menuitem" data-new-i="${i}">${icon(ic)}${n}${k ? `<kbd>${k}</kbd>` : ''}</button>`).join(''));
  if (!el) return; el.setAttribute('role', 'menu'); el.firstElementChild.focus();
  el.onclick = (e) => { const b = e.target.closest('[data-new-i]'); if (!b) return; closeFloat(); drawer(false); NEW_ITEMS[+b.dataset.newI][3](); };
  el.onkeydown = (e) => { const bs = [...el.children], k = bs.indexOf(document.activeElement); if (e.key === 'ArrowDown') bs[(k + 1) % bs.length].focus(); else if (e.key === 'ArrowUp') bs[(k - 1 + bs.length) % bs.length].focus(); else return; e.preventDefault(); };
}
function openNotif(btn = byId('bell')) {
  const head = `<div class="notif-h">Alertas <small>${ALERTS.length ? plural(ALERTS.length, 'item', 'itens') : ''}</small></div>`;
  const list = ALERTS.length
    ? `<ul class="notif-list">${ALERTS.map(([c, m, v]) => `<li><button type="button" data-goto="${v}"><span class="dot ${c === 'neg' ? 'bill' : ''}" style="${c === 'neg' ? '' : 'background:var(--warn)'}"></span><span>${esc(m)}</span></button></li>`).join('')}</ul>`
    : '<p class="notif-empty">Tudo em dia: nenhuma conta vencendo e nenhum orçamento estourado.</p>';
  const el = openFloat('notif', btn, head + list); if (!el) return;
  el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', 'Alertas');
  el.onclick = (e) => { if (e.target.closest('[data-goto]')) closeFloat(); };
  el.querySelector('button')?.focus();
}

/* ---------- 4. BUSCA RÁPIDA (Ctrl K ou /) ---------- */
const norm = (s) => String(s || '').normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();
let cmdSel = 0, cmdItems = [];
function cmdSource(q) {
  const out = [], Q = norm(q).trim(), has = (s) => !Q || norm(s).includes(Q);
  const go = [...document.querySelectorAll('#nav [data-view]')].map((b) => ({ g: 'Ir para', ic: b.dataset.icon, label: TITLES[b.dataset.view], run: () => showView(b.dataset.view) }));
  const actions = [
    { label: 'Novo lançamento', ic: 'plus', hint: 'N', run: () => editTransaction() }, { label: 'Nova tarefa', ic: 'tasks', run: () => editTask() },
    { label: 'Novo compromisso', ic: 'calendar', run: () => editEvent() }, { label: 'Nova nota', ic: 'note', run: () => editNote() },
    { label: prefs.theme === 'dark' ? 'Usar tema claro' : 'Usar tema escuro', ic: prefs.theme === 'dark' ? 'sun' : 'moon', run: () => { prefs.theme = prefs.theme === 'dark' ? 'light' : 'dark'; applyPrefs(); } },
    { label: document.body.classList.contains('hide-values') ? 'Mostrar valores' : 'Ocultar valores', ic: 'eye', hint: 'H', run: () => setHide(!document.body.classList.contains('hide-values')) },
    { label: 'Exportar backup', ic: 'download', run: () => exportBackup() }, { label: 'Configurações e dados', ic: 'settings', run: () => openSettings() },
  ].map((a) => ({ g: 'Ações', ...a }));
  out.push(...actions.filter((a) => has(a.label)), ...go.filter((a) => has(a.label)));
  if (Q.length >= 2) {
    const tx = state.transactions.filter((t) => norm(t.desc).includes(Q) || norm(t.category).includes(Q)).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 6);
    out.push(...tx.map((t) => ({ g: 'Lançamentos', ic: t.type === 'receita' ? 'trend' : 'swap', label: t.desc, hint: `${fmtDate(t.date)} · ${t.type === 'receita' ? '+' : '−'}${brl(t.amount)}`, run: () => editTransaction(t.id) })));
    const tk = (state.tasks || []).filter((t) => norm(t.title).includes(Q)).slice(0, 5);
    out.push(...tk.map((t) => ({ g: 'Tarefas', ic: 'tasks', label: t.title, hint: t.done ? 'concluída' : t.due ? fmtDate(t.due) : '', run: () => editTask(t.id) })));
    const ev = (state.events || []).filter((t) => norm(t.title).includes(Q)).slice(0, 5);
    out.push(...ev.map((t) => ({ g: 'Compromissos', ic: 'calendar', label: t.title, hint: fmtDate(t.date) + (t.time ? ' ' + t.time : ''), run: () => editEvent(t.id) })));
    const nt = (state.notes || []).filter((t) => norm(`${t.title} ${t.body} ${t.tag}`).includes(Q)).slice(0, 5);
    out.push(...nt.map((t) => ({ g: 'Notas', ic: 'note', label: t.title, hint: t.tag ? '#' + t.tag : '', run: () => editNote(t.id) })));
  }
  return out;
}
function cmdRender() {
  const d = byId('cmdk'), list = d.querySelector('.cmdk-list'); cmdItems = cmdSource(d.querySelector('input').value);
  cmdSel = Math.min(cmdSel, Math.max(cmdItems.length - 1, 0));
  let g = '', h = '';
  cmdItems.forEach((it, i) => {
    if (it.g !== g) { g = it.g; h += `<li class="grp" role="presentation">${g}</li>`; }
    h += `<li role="presentation"><button type="button" role="option" id="cmd-${i}" data-i="${i}" aria-selected="${i === cmdSel}">${icon(it.ic || 'right')}<span>${esc(it.label)}</span>${it.hint ? `<small>${esc(it.hint)}</small>` : ''}</button></li>`;
  });
  list.innerHTML = h || '<li class="cmdk-empty">Nada encontrado. Tente outra palavra.</li>';
  d.querySelector('input').setAttribute('aria-activedescendant', cmdItems.length ? 'cmd-' + cmdSel : '');
  byId('cmd-' + cmdSel)?.scrollIntoView({ block: 'nearest' });
}
function openCmd() {
  let d = byId('cmdk');
  if (!d) {
    d = document.createElement('dialog'); d.id = 'cmdk'; d.setAttribute('aria-label', 'Buscar e ir para');
    d.innerHTML = `<div class="cmdk-in">${icon('search')}<input type="text" role="combobox" aria-expanded="true" aria-controls="cmdk-list" aria-autocomplete="list" placeholder="Buscar lançamentos, tarefas, notas ou ir para uma tela…" autocomplete="off"></div>
      <ul class="cmdk-list" id="cmdk-list" role="listbox"></ul><div class="cmdk-foot"><span><kbd>↑</kbd> <kbd>↓</kbd> navegar</span><span><kbd>Enter</kbd> abrir</span><span><kbd>Esc</kbd> fechar</span></div>`;
    document.body.append(d);
    const inp = d.querySelector('input');
    inp.addEventListener('input', () => { cmdSel = 0; cmdRender(); });
    inp.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); const n = cmdItems.length; if (!n) return; cmdSel = (cmdSel + (e.key === 'ArrowDown' ? 1 : -1) + n) % n; cmdRender(); }
      else if (e.key === 'Enter') { e.preventDefault(); cmdRun(cmdSel); }
    });
    d.addEventListener('click', (e) => { const b = e.target.closest('[data-i]'); if (b) cmdRun(+b.dataset.i); else if (e.target === d) d.close(); });
  }
  closeFloat(); drawer(false); d.querySelector('input').value = ''; cmdSel = 0; cmdRender(); d.showModal(); d.querySelector('input').focus();
}
function cmdRun(i) { const it = cmdItems[i]; if (!it) return; byId('cmdk').close(); it.run(); }

/* ---------- 5. CONFIGURAÇÕES ---------- */
const ACCENTS = [['#2f5fd0', 'Azul'], ['#0f7a6c', 'Verde-petróleo'], ['#6d45c9', 'Violeta'], ['#c2410c', 'Laranja queimado'], ['#b8336a', 'Framboesa'], ['#3b4a5e', 'Grafite']];
function syncSettings() {
  document.querySelectorAll('[data-theme-set]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.themeSet === prefs.theme)));
  document.querySelectorAll('[data-accent]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.accent.toLowerCase() === prefs.accent.toLowerCase())));
}
function openSettings() { drawer(false); closeFloat(); syncSettings(); byId('settings').showModal(); }

/* ---------- 6. EVENTOS ---------- */
const typing = () => /INPUT|SELECT|TEXTAREA/.test(document.activeElement?.tagName) || document.activeElement?.isContentEditable;
function shiftMonth(n) { const m = byId('month'); m.value = addMonths(m.value || today().slice(0, 7), n); fire(m); }
function clearTxFilters() {
  ['#f-search', '#f-from', '#f-to'].forEach((s) => ($(s).value = '')); ['#f-kind', '#f-cat', '#f-status'].forEach((s) => ($(s).value = ''));
  $('#f-all').checked = false; renderAll();
}
document.addEventListener('DOMContentLoaded', () => {
  // cores de destaque prontas, antes do seletor livre
  byId('swatches').insertAdjacentHTML('afterbegin', ACCENTS.map(([c, n]) => `<button type="button" data-accent="${c}" style="background:${c};color:${c}" aria-label="${n}" title="${n}"></button>`).join(''));
  hydrateIcons();

  byId('menu-btn').onclick = () => drawer(true);
  byId('side-close').onclick = byId('scrim').onclick = () => drawer(false);
  byId('btn-new').onclick = (e) => openNewMenu(e.currentTarget);
  byId('bell').onclick = (e) => openNotif(e.currentTarget);
  byId('btn-search').onclick = openCmd;
  byId('btn-settings').onclick = openSettings;
  byId('m-prev').onclick = () => shiftMonth(-1); byId('m-next').onclick = () => shiftMonth(1);
  byId('f-more').onclick = (e) => { const adv = byId('f-adv'), open = adv.hidden; adv.hidden = !open; e.currentTarget.setAttribute('aria-expanded', String(open)); };
  byId('f-clear').onclick = clearTxFilters;
  byId('settings').addEventListener('click', (e) => {
    const t = e.target.closest('[data-theme-set],[data-accent],[data-close]'); if (!t) return;
    if (t.dataset.themeSet) { prefs.theme = t.dataset.themeSet; applyPrefs(); }
    else if (t.dataset.accent) { prefs.accent = t.dataset.accent; byId('accent').value = t.dataset.accent; applyPrefs(); }
    else byId('settings').close();
    syncSettings();
  });
  byId('accent').addEventListener('input', syncSettings);

  document.addEventListener('click', (e) => {
    const t = e.target;
    if (t.closest('[data-open-menu]')) return drawer(true);
    if (t.closest('[data-new]')) return openNewMenu(t.closest('[data-new]'));
    if (t.closest('[data-open-notif]')) return openNotif();
    if (t.closest('[data-close-modal]')) return byId('modal').close();
    if (t.closest('[data-clear-filters]')) return clearTxFilters();
    if (t.closest('#nav [data-view]') && isNarrow()) drawer(false);
    if (popFor && !t.closest('.pop') && !t.closest('[aria-expanded=true]')) closeFloat();
  });
  addEventListener('resize', () => { closeFloat(); if (!isNarrow()) drawer(false); });
  addEventListener('scroll', () => document.querySelector('.top')?.classList.toggle('stuck', scrollY > 4), { passive: true });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { if (popFor) { e.preventDefault(); const b = popFor; closeFloat(); b.focus(); return; } if (byId('side').classList.contains('open')) return drawer(false); }
    if (document.querySelector('dialog[open]')) return;
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); return openCmd(); }
    if (typing() || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === '/') { e.preventDefault(); openCmd(); }
    else if (e.key.toLowerCase() === 'h') setHide(!document.body.classList.contains('hide-values'));
    else if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && MONTH_VIEWS.includes(currentView())) shiftMonth(e.key === 'ArrowLeft' ? -1 : 1);
  });
});
