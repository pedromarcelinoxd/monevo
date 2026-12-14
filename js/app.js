'use strict';
/* =====================================================================
   Monevo – gestão financeira pessoal
   Seções: 1 Estado/persistência · 2 Utilidades · 3 Formulário modal
           4 Painel · 5 Transações · 6 Orçamento · 7 Metas
           8 Investimentos · 9 Relatórios · 10 Navegação e eventos
   ===================================================================== */

/* ---------- 1. ESTADO E PERSISTÊNCIA (localStorage) ---------- */
let KEY = 'caderno_contas_v1';   // com a nuvem ligada, o cloud.js troca por uma chave por usuário
const CATS_DESPESA = ['Moradia', 'Alimentação', 'Transporte', 'Saúde', 'Educação', 'Lazer', 'Compras', 'Contas', 'Outros', 'Cofrinho'];
const CATS_RECEITA = ['Salário', 'Freelance', 'Rendimentos', 'Outros', 'Cofrinho'];
const TIPOS_INV = ['Renda fixa', 'Ações', 'Fundos', 'FIIs', 'Cripto', 'Outros'];
const KINDS = ['Renda', 'Gasto fixo', 'Gasto variável'];

/** Lê os dados salvos; se não houver (ou estiverem corrompidos), começa vazio. */
function load() {
  const base = { transactions: [], budgets: {}, goals: [], investments: [], piggies: [] };
  try { return Object.assign(base, JSON.parse(localStorage.getItem(KEY))); } catch { return base; }
}
let state = load();

/** Salva no navegador e redesenha a tela. */
function save() { applyRecurring(); if (typeof pgReconcile === 'function') pgReconcile(); localStorage.setItem(KEY, JSON.stringify(state)); renderAll(); if (typeof cloudChanged === 'function') cloudChanged(); }

/* ---------- 2. UTILIDADES ---------- */
const $ = (s) => document.querySelector(s);
const brl = (v) => (+v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pad = (n) => String(n).padStart(2, '0');
const fmtDate = (d) => d.split('-').reverse().join('/');
/** Data curta: dd/mm no ano corrente, dd/mm/aa nos outros. */
const fmtShort = (d) => (d.slice(0, 4) === today().slice(0, 4) ? fmtDate(d).slice(0, 5) : fmtDate(d).slice(0, 6) + d.slice(2, 4));
const today = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const monthOf = (d) => d.slice(0, 7);
/** Soma n meses a um "AAAA-MM". */
const addMonths = (ym, n) => { const [y, m] = ym.split('-').map(Number); const d = new Date(y, m - 1 + n, 1); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`; };
const monthLabel = (ym) => { const [y, m] = ym.split('-'); return new Date(y, m - 1, 1).toLocaleDateString('pt-BR', { month: 'short', year: '2-digit' }); };
const curMonth = () => $('#month').value || today().slice(0, 7);
const inMonth = (ym) => state.transactions.filter((t) => monthOf(t.date) === ym);
const sum = (list, type) => list.filter((t) => t.type === type && !(type === 'receita' && t.paid === false)).reduce((a, t) => a + t.amount, 0);
const pct = (a, b) => (b ? (a / b) * 100 : 0);
const card = (label, value, cls = '', extra = '') => `<div class="card ${cls}"><small>${label}</small><strong>${value}</strong>${extra}</div>`;
const bar = (p) => `<div class="prog ${p > 100 ? 'over' : p >= 80 ? 'warn' : ''}"><i style="width:${Math.min(p, 100)}%"></i></div>`;
/** Linha vazia de tabela: título, explicação e (opcional) um botão que ensina o próximo passo. */
const empty = (cols, msg, action = '') => `<tr><td class="empty" colspan="${cols}">${msg}${action}</td></tr>`;
/** Cor estável por categoria (a mesma do gráfico de despesas por categoria). */
const catColor = (c) => (CATS_RECEITA.includes(c) && !CATS_DESPESA.includes(c) ? 'var(--pos)' : COLORS[Math.max(CATS_DESPESA.indexOf(c), 0) % COLORS.length]);
const catTag = (c) => `<span class="tag"><i style="background:${catColor(c)}"></i>${esc(c)}</span>`;
/** Grupo de ações de uma linha: ação principal em texto + ícones. */
const acts = (...items) => `<td class="acts"><span class="acts-in">${items.join('')}</span></td>`;
const catList = () => [...new Set([...CATS_RECEITA, ...CATS_DESPESA])];

/* ---------- 2b. PAGAMENTOS, ALERTAS, RECORRÊNCIAS E TEMA ---------- */
const METHODS = ['Pix', 'Transferência', 'Boleto', 'Cartão', 'Dinheiro', 'Débito automático', 'Outro'];
const r2c = (x) => Math.round(x * 100) / 100;
const remaining = (t) => t.amount - (t.paidAmount || 0);
const STATUS = { pago: 'Pago', pendente: 'A vencer', proximo: 'Vence em breve', vencido: 'Vencido' };
/** Situação de uma despesa. Lançamentos antigos (sem campo "paid") contam como pagos. */
function status(t) {
  if (t.type !== 'despesa') return '';
  if (t.paid !== false) return 'pago';
  const diff = (new Date(t.due || t.date) - new Date(today())) / 864e5;
  return diff < 0 ? 'vencido' : diff <= 7 ? 'proximo' : 'pendente';
}
const badge = (t) => { if (t.type === 'receita') return t.paid === false ? '<span class="badge proximo">A receber</span>' : '<span class="badge pago">Recebido</span>'; const s = status(t); if (!s) return ''; const d5 = (x) => fmtDate(x).slice(0, 5), due = t.due || t.date;
  const txt = s === 'pago' ? (t.paidDate ? 'Pago em ' + d5(t.paidDate) : 'Pago') : (s === 'vencido' ? 'Venceu ' : 'Vence ') + d5(due) + (t.paidAmount ? ' · parcial' : '');
  return `<span class="badge ${s}" title="${s === 'pago' ? STATUS.pago : STATUS[s] + (t.paidAmount ? ' · já pago ' + brl(t.paidAmount) : '')}">${txt}</span>`; };
const openSum = (...k) => state.transactions.filter((t) => k.includes(status(t))).reduce((a, t) => a + remaining(t), 0);

/** Notificação temporária no canto da tela. */
function toast(msg, type = 'ok') {
  const el = Object.assign(document.createElement('div'), { className: 'toast ' + type, textContent: msg });
  $('#toasts').append(el); setTimeout(() => el.remove(), 3800);
}
/** Alertas (contas vencidas/próximas, orçamentos e dívidas). A lista completa vai para o sino;
    as telas de resumo mostram só uma faixa curta, para não empurrar o conteúdo para baixo. */
let ALERTS = [];
const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;
function renderAlerts() {
  const msgs = [], n = (s) => state.transactions.filter((t) => status(t) === s).length;
  const nv = n('vencido'), np = n('proximo');
  if (nv) msgs.push(['neg', `${plural(nv, 'conta vencida', 'contas vencidas')} somando ${brl(openSum('vencido'))}`, 'payments']);
  if (np) msgs.push(['warn', `${plural(np, 'conta vence', 'contas vencem')} nos próximos 7 dias (${brl(openSum('proximo'))})`, 'payments']);
  const list = inMonth(today().slice(0, 7)).filter((t) => t.type === 'despesa');
  let over = 0, near = 0;
  CATS_DESPESA.forEach((c) => {
    const b = state.budgets[c]; if (!b) return;
    const p = pct(list.filter((t) => t.category === c).reduce((a, t) => a + t.amount, 0), b);
    if (p >= 100) { over++; msgs.push(['neg', `Orçamento de ${c} estourado (${p.toFixed(0)}%)`, 'budget']); }
    else if (p >= 80) { near++; msgs.push(['warn', `${c}: ${p.toFixed(0)}% do orçamento do mês já foi usado`, 'budget']); }
  });
  const debts = typeof debtAlerts === 'function' ? debtAlerts().map((a) => [...a, 'debts']) : [];
  msgs.push(...debts);
  ALERTS = msgs;
  // Faixa curta: só nas telas de resumo e na tela a que o alerta se refere
  const v = currentView(), parts = [];
  if (nv) parts.push(['neg', `<b>${plural(nv, 'conta vencida', 'contas vencidas')}</b> (${brl(openSum('vencido'))})`]);
  if (np) parts.push(['warn', `<b>${plural(np, 'conta', 'contas')}</b> vencem em 7 dias`]);
  if (over) parts.push(['neg', `<b>${plural(over, 'orçamento estourado', 'orçamentos estourados')}</b>`]);
  if (near) parts.push(['warn', `<b>${plural(near, 'categoria', 'categorias')}</b> acima de 80% do orçamento`]);
  if (debts.length) parts.push(['warn', `<b>${plural(debts.length, 'aviso', 'avisos')}</b> de dívidas`]);
  const show = parts.length && ['today', 'dashboard', 'payments', 'budget', 'debts'].includes(v);
  $('#alerts').innerHTML = show ? `<div class="attn ${parts.some((p) => p[0] === 'neg') ? 'neg' : ''}" role="status">${icon('alert')}<ul>${parts.map(([c, m]) => `<li class="${c}">${m}</li>`).join('')}</ul><button class="mini" type="button" data-open-notif>Ver detalhes</button></div>` : '';
  // Contadores no menu lateral
  const setN = (id, x) => { const el = byId(id); if (el) el.textContent = x || ''; };
  setN('nn-pay', nv + np); setN('nn-bud', over);
  setN('nn-tasks', (state.tasks || []).filter((t) => !t.done && t.due && t.due <= today()).length);
}
function budgetToast(t) {
  const b = state.budgets[t.category]; if (t.type !== 'despesa' || !b) return;
  const p = pct(inMonth(monthOf(t.date)).filter((x) => x.type === 'despesa' && x.category === t.category).reduce((a, x) => a + x.amount, 0), b);
  if (p >= 100) toast(`Orçamento de ${t.category} estourado (${p.toFixed(0)}%)`, 'neg'); else if (p >= 80) toast(`${t.category}: ${p.toFixed(0)}% do orçamento`, 'warn');
}
/** Gera os lançamentos de parcelas/assinaturas/recorrências (idempotente: nunca duplica o mesmo mês). */
function applyRecurring() {
  state.recurring ||= [];
  const limit = addMonths(today().slice(0, 7), 1);
  state.recurring.forEach((r) => {
    const n = r.count || 0, first = r.start.slice(0, 7), last = n ? addMonths(first, n - 1) : limit;
    for (let m = first, i = 1; m <= last; m = addMonths(m, 1), i++) {
      if ((r.skip || []).includes(m) || state.transactions.some((t) => t.ruleId === r.id && t.ym === m)) continue;
      const due = `${m}-${pad(Math.min(+r.start.slice(8), 28))}`;
      state.transactions.push({ id: `${r.id}_${m}`, ruleId: r.id, ym: m, kind: r.mode === 'Parcelado' ? 'Gasto variável' : 'Gasto fixo', type: 'despesa',
        desc: r.mode === 'Parcelado' ? `${r.desc} (${i}/${n})` : r.desc, amount: r.amount, category: r.category, date: due, due, paid: false, paidDate: '' });
    }
  });
}
/** Tema: claro/escuro + cor de destaque (salvo à parte em localStorage). */
const prefs = Object.assign({ theme: matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light', accent: '#2f5fd0' }, JSON.parse(localStorage.getItem('caderno_prefs') || '{}'));
function applyPrefs() {
  document.documentElement.dataset.theme = prefs.theme;
  document.documentElement.style.setProperty('--primary', prefs.accent);
  localStorage.setItem('caderno_prefs', JSON.stringify(prefs)); renderAll();
}
const statusCards = (list) => {
  const s = (...k) => list.filter((t) => k.includes(status(t))).reduce((a, t) => a + (k.includes('pago') ? t.amount : remaining(t)), 0);
  return card('Pagas', brl(s('pago')), 'pos') + card('A pagar no mês', brl(s('pendente', 'proximo', 'vencido')), 'warn') + card('Vencidas (total)', brl(openSum('vencido')), openSum('vencido') ? 'neg' : '');
};
/** Gráfico de status + tabela de contas vencidas/próximas do vencimento. */
function renderPending(list) {
  const by = (s) => list.filter((t) => status(t) === s).reduce((a, t) => a + (s === 'pago' ? t.amount : remaining(t)), 0);
  draw('ch-status', { type: 'doughnut', data: { labels: ['Pagas', 'A vencer', 'Vencem em breve', 'Vencidas'], datasets: [{ data: [by('pago'), by('pendente'), by('proximo'), by('vencido')], backgroundColor: ['#138a63', '#7f8da0', '#d98a12', '#d6455d'] }] },
    options: { plugins: { tooltip: { callbacks: { label: (c) => `${c.label}: ${brl(c.parsed)}` } } } } });
  const open = state.transactions.filter((t) => ['vencido', 'proximo'].includes(status(t))).sort((a, b) => (a.due || a.date).localeCompare(b.due || b.date)).slice(0, 8);
  $('#pending').innerHTML = open.map((t) => `<tr class="${status(t) === 'vencido' ? 'late' : ''}"><td class="desc">${esc(t.desc)}</td><td>${badge(t)}</td><td class="num">${brl(remaining(t))}</td>
    ${acts(`<button class="mini go" data-act="pay-tx" data-id="${t.id}">Pagar</button>`)}</tr>`).join('') || empty(4, '<strong>Tudo em dia</strong>Nenhuma conta vencida ou vencendo nos próximos 7 dias.');
}

/** Cria/recria um gráfico Chart.js (e avisa se a biblioteca não carregou). */
const charts = {};
function draw(id, cfg) {
  if (typeof Chart === 'undefined') { $('#' + id).parentElement.textContent = 'Gráfico indisponível: conecte-se à internet para carregar o Chart.js.'; return; }
  const css = getComputedStyle(document.documentElement), v = (k) => css.getPropertyValue(k).trim();
  const D = Chart.defaults;
  D.color = v('--mute'); D.borderColor = v('--line'); D.font.family = 'Manrope, system-ui, sans-serif'; D.font.size = 12;
  D.plugins.legend.labels.usePointStyle = true; D.plugins.legend.labels.boxWidth = 8; D.plugins.legend.labels.boxHeight = 8; D.plugins.legend.labels.color = v('--ink-2');
  Object.assign(D.plugins.tooltip, { backgroundColor: v('--ink'), titleColor: v('--bg'), bodyColor: v('--bg'), padding: 10, cornerRadius: 8, boxPadding: 4, usePointStyle: true });
  D.elements.bar.borderRadius = 5; D.elements.arc.borderColor = v('--card'); D.elements.arc.borderWidth = 2; D.elements.line.borderWidth = 2;
  // As cores fixas do código viram as cores do tema atual (claro/escuro e cor de destaque)
  const map = { '#138a63': v('--pos'), '#d6455d': v('--neg'), '#2f5fd0': v('--primary'), '#d98a12': v('--warn'), '#7f8da0': v('--line-2'),
    'rgba(47,95,208,.15)': `color-mix(in srgb, ${v('--primary')} 14%, transparent)`, 'rgba(214,69,93,.15)': `color-mix(in srgb, ${v('--neg')} 14%, transparent)` };
  const fix = (c) => (Array.isArray(c) ? c.map(fix) : map[c] || c);
  (cfg.data.datasets || []).forEach((ds) => { ['backgroundColor', 'borderColor'].forEach((k) => ds[k] && (ds[k] = fix(ds[k]))); if (ds.fill && typeof ds.backgroundColor === 'string' && ds.backgroundColor.startsWith('color-mix')) ds.backgroundColor = toRgba(ds.borderColor, .12); });
  charts[id]?.destroy();
  const doughnut = cfg.type === 'doughnut';
  cfg.options = Object.assign({ responsive: true, maintainAspectRatio: false, interaction: { mode: doughnut ? 'nearest' : 'index', intersect: doughnut },
    ...(doughnut ? { cutout: '68%', plugins: { legend: { position: 'right' } } } : {}) }, cfg.options);
  if (doughnut) cfg.options.plugins = Object.assign({ legend: { position: innerWidth < 600 ? 'bottom' : 'right' } }, cfg.options.plugins);
  if (cfg.options.scales) Object.values(cfg.options.scales).forEach((s) => Object.assign(s, { border: { display: false }, grid: { color: v('--line') } }));
  if (!doughnut && cfg.data.datasets.length < 2) cfg.options.plugins = Object.assign({ legend: { display: false } }, cfg.options.plugins);
  if (!doughnut) cfg.options.scales = Object.assign({ x: { grid: { display: false }, border: { display: false } } }, cfg.options.scales);
  charts[id] = new Chart($('#' + id), cfg);
}
/** Converte uma cor CSS (hex) em rgba com transparência, para áreas preenchidas dos gráficos. */
function toRgba(c, a) {
  const m = /^#?([\da-f]{2})([\da-f]{2})([\da-f]{2})$/i.exec(String(c).trim());
  return m ? `rgba(${parseInt(m[1], 16)},${parseInt(m[2], 16)},${parseInt(m[3], 16)},${a})` : c;
}
const money = { ticks: { callback: (v) => brl(v) } };
const tip = { plugins: { tooltip: { callbacks: { label: (c) => `${c.dataset.label || c.label}: ${brl(c.parsed.y ?? c.parsed)}` } } } };
const COLORS = ['#2f5fd0', '#138a63', '#d6455d', '#d98a12', '#7c4dcc', '#0e9bb5', '#c2559a', '#5b7083', '#8aa31f'];

/* ---------- 3. FORMULÁRIO MODAL GENÉRICO COM VALIDAÇÃO ---------- */
/**
 * fields: [{name,label,type:'text|number|date|select',options,required}]
 * Valida ao enviar; chama onSave(dados) só se tudo estiver correto.
 */
function openForm(title, fields, values, onSave) {
  const dlg = $('#modal'), form = $('#modal-form');
  $('#modal-title').textContent = title; form.className = '';
  form.innerHTML = fields.map((f) => {
    const v = values[f.name] ?? '';
    const input = f.type === 'textarea' ? `<textarea name="${f.name}" rows="6">${esc(v)}</textarea>` : f.type === 'select'
      ? `<select name="${f.name}">${(f.options || []).map((o) => `<option ${o === v ? 'selected' : ''}>${o}</option>`).join('')}</select>`
      : `<input name="${f.name}" type="${f.type}" value="${esc(v)}" ${f.type === 'number' ? 'step="0.01" inputmode="decimal" placeholder="0,00"' : ''} ${f.type === 'text' ? 'autocomplete="off"' : ''}>`;
    return `<label class="${f.cls || ''}">${f.label}${input}<small class="msg" data-for="${f.name}"></small></label>`;
  }).join('') + `<div class="actions"><button type="button" class="btn ghost" id="cancel">Cancelar</button><button class="btn">Salvar</button></div>`;

  $('#cancel').onclick = () => dlg.close();
  form.onsubmit = (e) => {
    e.preventDefault();
    const data = {}; let ok = true;
    fields.forEach((f) => {
      const el = form.elements[f.name]; let val = el.value.trim(), msg = '';
      if (f.required && !val) msg = 'Campo obrigatório.';
      else if (f.type === 'number' && val && !(f.zero ? +val >= 0 : +val > 0)) msg = f.zero ? 'Não use valores negativos.' : 'Informe um valor maior que zero.';
      else if (f.type === 'date' && val && isNaN(new Date(val))) msg = 'Data inválida.';
      else if (f.check) msg = f.check(val, form) || '';
      form.querySelector(`[data-for="${f.name}"]`).textContent = msg;
      el.classList.toggle('err', !!msg);
      if (msg) ok = false;
      data[f.name] = f.type === 'number' ? +val : val;
    });
    if (!ok) return form.querySelector('.err')?.focus();
    dlg.close(); onSave(data);
  };
  dlg.showModal();
  form.querySelector('input:not([type=hidden]),textarea')?.focus();
  return form;
}

/* ---------- 4. PAINEL ---------- */
function renderDashboard() {
  const ym = curMonth(), list = inMonth(ym);
  const rec = sum(list, 'receita'), des = sum(list, 'despesa'), saldo = rec - des;
  $('#month-head').textContent = 'Resumo de ' + new Date(ym + '-01T12:00').toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });
  $('#cards').innerHTML =
    card('Receitas', brl(rec), 'pos', pendInc(list)) + card('Despesas', brl(des), 'neg') +
    card('Resultado', brl(saldo), saldo >= 0 ? 'pos' : 'neg', '<small>Receitas − despesas do mês</small>') +
    card('Taxa de economia', rec ? pct(saldo, rec).toFixed(1) + '%' : '—', '', '<small>Referência comum: 20%</small>');
  $('#cards-status').innerHTML = statusCards(list);

  renderPending(list); renderBalances();
  if (typeof renderExtras === 'function') renderExtras(list, ym);
  // Barras: últimos 6 meses
  const m6 = Array.from({ length: 6 }, (_, i) => addMonths(ym, i - 5));
  draw('ch-bars', { type: 'bar', data: { labels: m6.map(monthLabel), datasets: [
    { label: 'Receitas', data: m6.map((m) => sum(inMonth(m), 'receita')), backgroundColor: '#138a63' },
    { label: 'Despesas', data: m6.map((m) => sum(inMonth(m), 'despesa')), backgroundColor: '#d6455d' }] },
    options: { scales: { y: money }, ...tip } });

  // Rosca: despesas por categoria no mês
  const byCat = CATS_DESPESA.map((c) => list.filter((t) => t.type === 'despesa' && t.category === c).reduce((a, t) => a + t.amount, 0));
  draw('ch-cat', { type: 'doughnut', data: { labels: CATS_DESPESA, datasets: [{ data: byCat, backgroundColor: COLORS }] },
    options: { plugins: { tooltip: { callbacks: { label: (c) => `${c.label}: ${brl(c.parsed)}` } } } } });

  // Linha: saldo acumulado até o fim de cada mês (12 meses)
  const m12 = Array.from({ length: 12 }, (_, i) => addMonths(ym, i - 11));
  const acc = m12.map((m) => { const l = state.transactions.filter((t) => monthOf(t.date) <= m); return sum(l, 'receita') - sum(l, 'despesa'); });
  draw('ch-line', { type: 'line', data: { labels: m12.map(monthLabel), datasets: [{ label: 'Saldo acumulado', data: acc, borderColor: '#2f5fd0', backgroundColor: 'rgba(47,95,208,.15)', fill: true, tension: .3 }] },
    options: { scales: { y: money }, ...tip } });

  // Comparação entre dois meses
  const cmpEl = $('#cmp-month'); if (!cmpEl.value) cmpEl.value = addMonths(ym, -1);
  const b = inMonth(cmpEl.value), brec = sum(b, 'receita'), bdes = sum(b, 'despesa');
  const row = (name, a, c, goodUp) => {
    const d = a - c, p = c ? (d / c) * 100 : 0, good = goodUp ? d >= 0 : d <= 0;
    return `<tr><td>${name}</td><td class="num">${brl(a)}</td><td class="num">${brl(c)}</td><td class="num ${d === 0 ? '' : good ? 'pos' : 'neg'}">${d >= 0 ? '+' : ''}${brl(d)} ${c ? `(${p.toFixed(1)}%)` : ''}</td></tr>`;
  };
  $('#cmp-table').innerHTML = `<tr><th></th><th class="num">${monthLabel(ym)}</th><th class="num">${monthLabel(cmpEl.value)}</th><th class="num">Diferença</th></tr>` +
    row('Receitas', rec, brec, true) + row('Despesas', des, bdes, false) + row('Saldo', saldo, brec - bdes, true);
}

/* ---------- 5. TRANSAÇÕES (adicionar, editar, excluir, filtrar) ---------- */
const TX_HEAD = '<tr><th>Data</th><th>Descrição</th><th>Categoria</th><th>Situação</th><th class="num">Valor</th><th><span class="sr">Ações</span></th></tr>';
/** Linha de um lançamento (usada em Transações e em Contas a pagar). */
function txRow(t) {
  const st = status(t), open = (t.type === 'receita' && t.paid === false) || (st && st !== 'pago');
  const main = st || t.type === 'receita' ? (open
    ? `<button class="mini go" data-act="pay-tx" data-id="${t.id}">${t.type === 'receita' ? 'Receber' : 'Pagar'}</button>`
    : ib('history', t.type === 'receita' ? 'Desfazer recebimento' : 'Desfazer pagamento', `data-act="pay-tx" data-id="${t.id}"`)) : '';
  return `<tr class="${st === 'vencido' ? 'late' : t.type === 'receita' && t.paid === false ? 'future' : ''}"><td title="${fmtDate(t.date)}">${fmtShort(t.date)}</td><td class="desc"><strong>${esc(t.desc)}</strong>${t.ruleId ? `<span class="rec-ic" title="Gerado por parcela/recorrência">${icon('repeat')}</span>` : ''}${t.pgMv ? `<span class="rec-ic" title="Ligado ao cofrinho: editar ou excluir aqui também atualiza o cofrinho">${icon('piggy')}</span>` : ''}<br><small>${t.kind}</small></td><td>${catTag(t.category)}</td>
    <td>${badge(t)}</td>
    <td class="num ${t.type === 'receita' ? 'pos' : 'neg'}">${t.type === 'receita' ? '+' : '−'} ${brl(t.amount)}</td>
    ${acts(main, ib('copy', 'Duplicar', `data-act="dup-tx" data-id="${t.id}"`), ib('edit', 'Editar', `data-act="edit-tx" data-id="${t.id}"`), ib('trash', 'Excluir', `data-act="del-tx" data-id="${t.id}"`, 'del'))}</tr>`;
}
const TX_COLS = 6;
/* Ordenação da tabela de Transações: clique no título da coluna (de novo inverte). Fica salva. */
const TX_SORT_COLS = [['date', 'Data'], ['desc', 'Descrição'], ['cat', 'Categoria'], ['status', 'Situação'], ['amount', 'Valor', 'num']];
const TX_SORT_FIRST = { date: 'desc', amount: 'desc' };   // ao clicar pela 1ª vez: datas e valores começam do maior
let txSort = (() => { try { const s = JSON.parse(localStorage.getItem('caderno_txsort')); if (s && TX_SORT_COLS.some((c) => c[0] === s.key) && ['asc', 'desc'].includes(s.dir)) return s; } catch { /* padrão */ } return { key: 'date', dir: 'desc' }; })();
const STATUS_RANK = { vencido: 0, proximo: 1, pendente: 2, pago: 3 };
const txStatusRank = (t) => (t.type === 'receita' ? (t.paid === false ? 2.5 : 4) : STATUS_RANK[status(t)] ?? 5);
const txSigned = (t) => (t.type === 'receita' ? t.amount : -t.amount);
const cmpText = (a, b) => a.localeCompare(b, 'pt-BR', { sensitivity: 'base' });
function txCompare(a, b) {
  const { key, dir } = txSort, m = dir === 'asc' ? 1 : -1;
  const by = { date: () => a.date.localeCompare(b.date), desc: () => cmpText(a.desc, b.desc), cat: () => cmpText(a.category, b.category), status: () => txStatusRank(a) - txStatusRank(b), amount: () => txSigned(a) - txSigned(b) }[key];
  // Desempate: data (na mesma direção quando a coluna é a data; senão, mais recente primeiro) e depois descrição
  return m * by() || (key === 'date' ? 0 : b.date.localeCompare(a.date)) || cmpText(a.desc, b.desc) || m * String(a.id).localeCompare(String(b.id));
}
function txSortHead() {
  const th = ([k, label, cls]) => {
    const on = txSort.key === k, dir = on ? txSort.dir : '';
    const hint = on ? (dir === 'asc' ? 'crescente' : 'decrescente') : '';
    return `<th class="sortable${cls ? ' ' + cls : ''}" aria-sort="${on ? (dir === 'asc' ? 'ascending' : 'descending') : 'none'}"><button type="button" class="th-sort${on ? ' on' : ''}" data-sort="${k}" title="Ordenar por ${label.toLowerCase()}${hint ? ' (agora: ' + hint + ')' : ''}">${label}<span class="sort-ic ${dir}" aria-hidden="true">${icon('down')}</span></button></th>`;
  };
  return '<tr>' + TX_SORT_COLS.map(th).join('') + '<th><span class="sr">Ações</span></th></tr>';
}
function setTxSort(key) {
  txSort = txSort.key === key ? { key, dir: txSort.dir === 'asc' ? 'desc' : 'asc' } : { key, dir: TX_SORT_FIRST[key] || 'asc' };
  localStorage.setItem('caderno_txsort', JSON.stringify(txSort));
  renderTransactions();
  document.querySelector(`#tx-table [data-sort="${key}"]`)?.focus();
}
document.addEventListener('click', (e) => { const b = e.target.closest('#tx-table [data-sort]'); if (b) setTxSort(b.dataset.sort); });
function renderTransactions() {
  const ym = curMonth(), q = $('#f-search').value.toLowerCase(), k = $('#f-kind').value, c = $('#f-cat').value, s = $('#f-status').value, all = $('#f-all').checked;
  const fr = $('#f-from').value, to = $('#f-to').value;   // intervalo de datas (tem prioridade sobre o mês)
  const list = state.transactions
    .filter((t) => (fr || to ? (!fr || t.date >= fr) && (!to || t.date <= to) : all || monthOf(t.date) === ym) && (!k || t.kind === k) && (!c || t.category === c) && (!s || (s === 'areceber' ? t.type === 'receita' && t.paid === false : status(t) === s)) && t.desc.toLowerCase().includes(q))
    .sort(txCompare);
  const filtered = q || k || c || s || all || fr || to;
  $('#f-more').classList.toggle('on', !!(all || fr || to));
  const tin = list.filter((t) => t.type === 'receita').reduce((a, t) => a + t.amount, 0), tout = list.filter((t) => t.type === 'despesa').reduce((a, t) => a + t.amount, 0);
  $('#tx-sum').innerHTML = list.length ? `<span><b>${plural(list.length, 'lançamento', 'lançamentos')}</b>${fr || to ? ' no período' : all ? ' em todos os meses' : ''}</span><span>Entradas <b class="pos">${brl(tin)}</b></span><span>Saídas <b class="neg">${brl(tout)}</b></span><span>Resultado <b>${brl(tin - tout)}</b></span>` : '';
  $('#tx-table').innerHTML = txSortHead() + (list.map(txRow).join('') || (filtered
    ? empty(TX_COLS, '<strong>Nada encontrado</strong>Nenhum lançamento combina com esses filtros.', '<br><button class="mini" type="button" data-clear-filters>Limpar filtros</button>')
    : empty(TX_COLS, '<strong>Nenhum lançamento neste mês</strong>Registre receitas e despesas para acompanhar o saldo, o orçamento e os relatórios.', '<br><button class="btn" type="button" data-act="new-tx">Novo lançamento</button>')));
}
/** Tela "Contas a pagar": só despesas em aberto (inclui as parcialmente pagas), da mais antiga para a mais recente. */
function renderPayments() {
  const l = state.transactions.filter((t) => ['vencido', 'proximo', 'pendente'].includes(status(t))).sort((a, b) => (a.due || a.date).localeCompare(b.due || b.date));
  const toGet = state.transactions.filter((t) => t.type === 'receita' && t.paid === false).reduce((a, t) => a + t.amount, 0);
  $('#pay-cards').innerHTML = card('Vencidas', brl(openSum('vencido')), openSum('vencido') ? 'neg' : '') + card('Vencem em 7 dias', brl(openSum('proximo')), openSum('proximo') ? 'warn' : '') + card('A vencer depois', brl(openSum('pendente'))) + card('A receber', brl(toGet), 'pos');
  $('#pay-table').innerHTML = TX_HEAD + (l.map(txRow).join('') || empty(TX_COLS, '<strong>Tudo pago</strong>Nenhuma despesa em aberto.'));
  const inc = state.transactions.filter((t) => t.type === 'receita' && t.paid === false).sort((a, b) => a.date.localeCompare(b.date));
  $('#inc-table').innerHTML = TX_HEAD + (inc.map(txRow).join('') || empty(TX_COLS, '<strong>Nada a receber</strong>Receitas com data futura aparecem aqui até você marcar como recebidas.'));
}
/** Sino do cabeçalho: quantos alertas existem (contas, orçamentos e dívidas). */
function updateBell() {
  const n = ALERTS.length, b = $('#bell');
  $('#bell-n').textContent = n > 9 ? '9+' : n; b.classList.toggle('has', n > 0);
  b.setAttribute('aria-label', n ? `Alertas: ${n}` : 'Alertas: nenhum');
}

function editTransaction(id) {
  const t = state.transactions.find((x) => x.id === id) || { kind: 'Gasto variável', date: today() };
  const form = openForm(id ? 'Editar lançamento' : 'Novo lançamento', [
    { name: 'kind', label: 'Tipo', type: 'select', options: KINDS, cls: 'full' },
    { name: 'amount', label: 'Valor (R$)', type: 'number', required: true, cls: 'big' },
    { name: 'desc', label: 'Descrição', type: 'text', required: true },
    { name: 'category', label: 'Categoria', type: 'select', options: [] },
    { name: 'date', label: 'Data (lançamento ou recebimento previsto)', type: 'date', required: true },
    { name: 'due', label: 'Data de vencimento', type: 'date' },
    { name: 'pay', label: 'Situação do pagamento', type: 'select', options: ['Pago', 'Não pago'] },
    { name: 'paidDate', label: 'Data do pagamento', type: 'date' },
    { name: 'rec', label: 'Situação da receita', type: 'select', options: ['Recebido', 'A receber'] },
  ], { ...t, rec: t.paid === false ? 'A receber' : 'Recebido', due: t.due || t.date, pay: t.paid === false ? 'Não pago' : 'Pago', paidDate: t.paidDate || (id ? '' : today()) }, (d) => {
    const exp = d.kind !== 'Renda', paid = exp ? d.pay === 'Pago' : d.rec === 'Recebido' && d.date <= today();
    const item = { ...(t.ruleId ? { ruleId: t.ruleId, ym: t.ym } : {}), ...(t.pgMv ? { pgId: t.pgId, pgMv: t.pgMv } : {}), ...(t.paidAmount ? { paidAmount: t.paidAmount, payments: t.payments } : {}), id: id || uid(), kind: d.kind, type: exp ? 'despesa' : 'receita', desc: d.desc, amount: d.amount,
      category: d.category, date: d.date, due: exp ? d.due || d.date : '', paid, paidDate: paid ? (exp ? d.paidDate || d.date : d.date) : '' };
    state.transactions = id ? state.transactions.map((x) => (x.id === id ? item : x)) : [...state.transactions, item];
    const fut = !exp && d.rec === 'Recebido' && !paid; save(); toast(fut ? 'Data futura: lançada como “A receber”.' : id ? 'Lançamento atualizado' : 'Lançamento salvo', fut ? 'warn' : 'ok'); budgetToast(item);
  });
  const el = form.elements;
  // Categorias mudam conforme o tipo; campos de pagamento só aparecem para despesas
  const syncCat = () => { const o = el.kind.value === 'Renda' ? CATS_RECEITA : CATS_DESPESA; el.category.innerHTML = o.map((x) => `<option ${x === t.category ? 'selected' : ''}>${x}</option>`).join(''); };
  const vis = () => { const inc = el.kind.value === 'Renda'; ['due', 'pay'].forEach((n) => (el[n].closest('label').hidden = inc)); el.rec.closest('label').hidden = !inc; el.paidDate.closest('label').hidden = inc || el.pay.value !== 'Pago'; };
  el.kind.addEventListener('change', () => { t.category = ''; syncCat(); vis(); });
  el.pay.addEventListener('change', vis);
  el.date.addEventListener('input', () => { if (el.kind.value === 'Renda' && el.date.value > today()) el.rec.value = 'A receber'; }); // data futura = a receber
  // Tipo vira um seletor segmentado (Renda / Gasto fixo / Gasto variável)
  const kl = el.kind.closest('label'), seg = document.createElement('div');
  seg.className = 'type-seg full'; seg.setAttribute('role', 'group'); seg.setAttribute('aria-label', 'Tipo de lançamento');
  seg.innerHTML = KINDS.map((k) => `<button type="button" data-k="${k}">${k === 'Renda' ? 'Receita' : k}</button>`).join('');
  const segSync = () => seg.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.k === el.kind.value)));
  seg.onclick = (e) => { const k = e.target.closest('[data-k]')?.dataset.k; if (!k || k === el.kind.value) return; el.kind.value = k; el.kind.dispatchEvent(new Event('change')); segSync(); };
  kl.hidden = true; kl.before(seg); form.classList.add('cols');
  syncCat(); vis(); segSync();
}

let lastBal = { now: 0, future: 0, owed: 0 };
/** Saldo REAL (só o que já entrou e já foi pago) separado do saldo PREVISTO (inclui receitas futuras). */
function renderBalances() {
  const T = state.transactions, sumOf = (f, g) => T.filter(f).reduce((a, t) => a + g(t), 0);
  const got = sumOf((t) => t.type === 'receita' && t.paid !== false, (t) => t.amount);
  const spent = sumOf((t) => t.type === 'despesa', (t) => (status(t) === 'pago' ? t.amount : t.paidAmount || 0));
  const future = sumOf((t) => t.type === 'receita' && t.paid === false, (t) => t.amount);
  const owed = sumOf((t) => t.type === 'despesa' && status(t) !== 'pago', remaining), now = got - spent;
  lastBal = { now, future, owed };
  $('#cards-bal').innerHTML = card('Saldo atual', brl(now), now >= 0 ? '' : 'neg', '<small>Só o que já foi recebido e pago</small>') +
    card('A receber', brl(future), 'fut', '<small>Ainda não entrou no saldo</small>') +
    card('Saldo previsto', brl(now + future - owed), 'fut', `<small>Atual + a receber − em aberto (${brl(owed)})</small>`);
}
/** Aviso no card de receitas do mês: quanto ainda vai entrar. */
const pendInc = (list) => { const v = list.filter((t) => t.type === 'receita' && t.paid === false).reduce((a, t) => a + t.amount, 0); return v ? `<small>+ ${brl(v)} a receber (previsto)</small>` : ''; };

/** Pagamento de conta: aceita qualquer valor (parcial ou total) e registra cada pagamento. */
function payTx(id) {
  const t = state.transactions.find((x) => x.id === id);
  if (t.type === 'receita') { const got = t.paid !== false; Object.assign(t, got ? { paid: false, paidDate: '' } : { paid: true, paidDate: today() }); save(); toast(got ? 'Recebimento desfeito' : 'Receita marcada como recebida'); return; }
  if (status(t) === 'pago') { Object.assign(t, { paid: false, paidDate: '', paidAmount: 0, payments: [] }); save(); toast('Pagamento desfeito'); return; }
  const rest = r2c(remaining(t));
  openForm('Registrar pagamento', [
    { name: 'v', label: `Valor pago (saldo da conta: ${brl(rest)})`, type: 'number', required: true },
    { name: 'date', label: 'Data do pagamento', type: 'date', required: true, check: (v) => (v > today() ? 'A data não pode ser futura.' : '') },
    { name: 'method', label: 'Forma de pagamento', type: 'select', options: METHODS },
  ], { v: rest, date: today(), method: METHODS[0] }, async (d) => {
    if (d.v > rest + 0.005 && !(await ask(`O valor excede o saldo de ${brl(rest)}. Registrar mesmo assim?`, 'Registrar'))) return;
    const v = Math.min(d.v, rest);
    t.payments = [...(t.payments || []), { id: uid(), date: d.date, amount: v, method: d.method }];
    t.paidAmount = r2c((t.paidAmount || 0) + v); t.due = t.due || t.date;
    if (t.amount - t.paidAmount <= 0.005) Object.assign(t, { paid: true, paidDate: d.date });
    save(); toast(t.paid ? 'Conta quitada' : `Pagamento parcial de ${brl(v)} registrado. Restam ${brl(remaining(t))}`);
  });
}
/** Exclui um lançamento (com confirmação); se veio de recorrência, não será gerado de novo. */
async function delTx(id) {
  const t = state.transactions.find((x) => x.id === id);
  if (!(await ask(`Excluir “${t.desc}”?${t.pgMv ? ' A movimentação no cofrinho também será excluída.' : ''}`, 'Excluir'))) return;
  const r = t.ruleId && state.recurring.find((x) => x.id === t.ruleId); if (r) r.skip = [...(r.skip || []), t.ym];
  state.transactions = state.transactions.filter((x) => x.id !== id); save(); toast('Lançamento excluído');
}

/* ---------- 5b. PARCELAS, ASSINATURAS E RECORRÊNCIAS ---------- */
function renderRecurring() {
  const R = state.recurring || [], monthly = R.filter((r) => r.mode !== 'Parcelado').reduce((a, r) => a + r.amount, 0);
  $('#rec-table').innerHTML = `<tr><th>Descrição</th><th>Tipo</th><th>Categoria</th><th class="num">Valor</th><th>1º vencimento</th><th>Progresso</th><th><span class="sr">Ações</span></th></tr>` +
    (R.map((r) => { const paid = state.transactions.filter((t) => t.ruleId === r.id && status(t) === 'pago').length;
      return `<tr><td class="desc"><strong>${esc(r.desc)}</strong></td><td>${r.mode}</td><td>${catTag(r.category)}</td><td class="num">${brl(r.amount)}</td><td>${fmtDate(r.start)}</td>
      <td>${r.count ? `<div class="use">${bar(pct(paid, r.count))}<small>${paid}/${r.count}</small></div>` : `<small>${paid} ${paid === 1 ? 'paga' : 'pagas'} · sem fim</small>`}</td>
      ${acts(ib('edit', 'Editar', `data-act="edit-rec" data-id="${r.id}"`), ib('trash', 'Excluir', `data-act="del-rec" data-id="${r.id}"`, 'del'))}</tr>`; }).join('')
      || empty(7, '<strong>Nenhuma parcela ou assinatura</strong>Cadastre uma compra parcelada, assinatura ou conta fixa e os lançamentos de cada mês aparecem sozinhos.'))
    + (monthly ? `<tr><th colspan="3">Assinaturas e recorrentes por mês</th><th class="num">${brl(monthly)}</th><th colspan="3"></th></tr>` : '');
}
function editRecurring(id) {
  const r = (state.recurring || []).find((x) => x.id === id) || { start: today(), mode: 'Assinatura' };
  openForm(id ? 'Editar parcela/recorrência' : 'Nova parcela/recorrência', [
    { name: 'mode', label: 'Tipo', type: 'select', options: ['Parcelado', 'Assinatura', 'Recorrente'] },
    { name: 'desc', label: 'Descrição', type: 'text', required: true },
    { name: 'amount', label: 'Valor da parcela/mensalidade (R$)', type: 'number', required: true },
    { name: 'category', label: 'Categoria', type: 'select', options: CATS_DESPESA },
    { name: 'start', label: '1º vencimento', type: 'date', required: true },
    { name: 'count', label: 'Nº de parcelas (vazio = sem fim)', type: 'number',
      check: (v, f) => (f.elements.mode.value === 'Parcelado' && !v ? 'Informe o número de parcelas.' : v && !Number.isInteger(+v) ? 'Use um número inteiro.' : '') },
  ], r, (d) => {
    const item = { id: id || uid(), mode: d.mode, desc: d.desc, amount: d.amount, category: d.category, start: d.start, count: d.count || 0, skip: [] };
    state.recurring ||= [];
    if (id) { state.transactions = state.transactions.filter((t) => t.ruleId !== id || status(t) === 'pago'); state.recurring = state.recurring.map((x) => (x.id === id ? item : x)); }
    else state.recurring.push(item);
    save(); toast('Salvo. Lançamentos mensais gerados.');
  });
}
async function delRec(id) {
  if (!(await ask('Excluir esta recorrência e seus lançamentos ainda não pagos?', 'Excluir'))) return;
  state.recurring = state.recurring.filter((x) => x.id !== id);
  state.transactions = state.transactions.filter((t) => t.ruleId !== id || status(t) === 'pago'); save(); toast('Recorrência excluída');
}

/* ---------- 6. ORÇAMENTO MENSAL ---------- */
function renderBudget() {
  const list = inMonth(curMonth()).filter((t) => t.type === 'despesa');
  let tb = 0, ts = 0, over = 0;
  const rows = CATS_DESPESA.map((c) => {
    const budget = state.budgets[c] || 0, spent = list.filter((t) => t.category === c).reduce((a, t) => a + t.amount, 0), p = pct(spent, budget);
    tb += budget; ts += spent;
    if (budget && p >= 100) over++;
    return `<tr><td>${catTag(c)}</td><td class="num"><input class="bud-in" type="number" min="0" step="0.01" inputmode="decimal" data-bud="${c}" value="${budget || ''}" placeholder="Sem limite" aria-label="Limite de ${c}"></td>
      <td class="num">${brl(spent)}</td><td class="num ${budget - spent < 0 ? 'neg' : ''}">${budget ? brl(budget - spent) : '—'}</td><td style="min-width:180px">${budget ? `<div class="use">${bar(p)}<small>${p.toFixed(0)}%</small></div>` : '<small>Defina um limite</small>'}</td></tr>`;
  }).join('');
  $('#bud-cards').innerHTML = card('Limite total', brl(tb)) + card('Gasto no mês', brl(ts), ts > tb && tb ? 'neg' : '') +
    card(tb - ts >= 0 ? 'Ainda pode gastar' : 'Acima do limite', brl(Math.abs(tb - ts)), tb - ts >= 0 ? 'pos' : 'neg') + card('Categorias estouradas', String(over), over ? 'neg' : '');
  $('#bud-table').innerHTML = `<tr><th>Categoria</th><th class="num">Limite mensal</th><th class="num">Gasto</th><th class="num">Restante</th><th>Uso</th></tr>${rows}
    <tr><th>Total</th><th class="num">${brl(tb)}</th><th class="num">${brl(ts)}</th><th class="num">${brl(tb - ts)}</th><th></th></tr>`;
}

/* ---------- 7. METAS DE ECONOMIA ---------- */
function renderGoals() {
  $('#goals').innerHTML = state.goals.map((g) => {
    const p = pct(g.saved, g.target), left = Math.max(g.target - g.saved, 0);
    let plan = '';
    if (g.deadline && left > 0) {
      const months = Math.max((new Date(g.deadline) - new Date()) / 2629800000, 1);
      plan = `<small>Guarde ${brl(left / Math.ceil(months))}/mês até ${fmtDate(g.deadline)}</small>`;
    }
    return `<div class="card goal ${p >= 100 ? 'pos' : ''}"><small>${esc(g.name)}</small><strong>${brl(g.saved)} <small>de ${brl(g.target)}</small></strong>
      ${bar(p)}<div class="goal-meta"><small>${p >= 100 ? 'Meta alcançada' : p.toFixed(0) + '% concluído'}</small><small>${left > 0 ? 'faltam ' + brl(left) : ''}</small></div>${plan ? plan : ''}
      <div class="card-acts"><button class="mini" data-act="aporte" data-id="${g.id}">${icon('plus')}Aporte</button><span style="flex:1"></span>${ib('edit', 'Editar meta', `data-act="edit-goal" data-id="${g.id}"`)}${ib('trash', 'Excluir meta', `data-act="del-goal" data-id="${g.id}"`, 'del')}</div></div>`;
  }).join('') || `<div class="card empty-card"><strong>Nenhuma meta ainda</strong><p class="hint">Uma meta mostra quanto guardar por mês para chegar lá no prazo, como uma reserva de emergência ou uma viagem.</p><button class="btn" data-act="new-goal">${icon('plus')}Criar meta</button></div>`;
}
function editGoal(id) {
  const g = state.goals.find((x) => x.id === id) || {};
  openForm(id ? 'Editar meta' : 'Nova meta', [
    { name: 'name', label: 'Nome da meta', type: 'text', required: true },
    { name: 'target', label: 'Valor da meta (R$)', type: 'number', required: true },
    { name: 'saved', label: 'Já guardado (R$)', type: 'number' },
    { name: 'deadline', label: 'Prazo (opcional)', type: 'date' },
  ], g, (d) => {
    const item = { id: id || uid(), name: d.name, target: d.target, saved: d.saved || 0, deadline: d.deadline };
    state.goals = id ? state.goals.map((x) => (x.id === id ? item : x)) : [...state.goals, item];
    save();
  });
}
function addAporte(id) {
  openForm('Novo aporte', [{ name: 'v', label: 'Valor guardado (R$)', type: 'number', required: true }], {}, (d) => {
    state.goals.find((g) => g.id === id).saved += d.v; save();
  });
}

/* ---------- 8. INVESTIMENTOS ---------- */
function renderInvestments() {
  const inv = state.investments, tot = inv.reduce((a, i) => a + i.invested, 0), cur = inv.reduce((a, i) => a + i.current, 0), gain = cur - tot;
  const pg = typeof piggyTotal === 'function' ? piggyTotal() : 0, pgY = typeof piggyYield === 'function' ? piggyYield() : 0, nPg = (state.piggies || []).length;
  $('#inv-cards').innerHTML = card('Patrimônio guardado', brl(cur + pg), 'pri', `<small>Cofrinhos ${brl(pg)} · Aplicações ${brl(cur)}</small>`) +
    card('Em cofrinhos', brl(pg), '', `<small>${nPg ? plural(nPg, 'cofrinho', 'cofrinhos') + (pgY ? ` · rendeu ${pgY >= 0 ? '+' : '−'}${brl(Math.abs(pgY))}` : '') : 'Nenhum cofrinho'}</small>`) +
    card('Rentabilidade das aplicações', `${gain >= 0 ? '+' : ''}${brl(gain)} <small>${pct(gain, tot).toFixed(1)}%</small>`, gain >= 0 ? 'pos' : 'neg', `<small>Aplicado ${brl(tot)}</small>`);
  if (typeof renderPiggies === 'function') renderPiggies();
  $('#inv-table').innerHTML = `<tr><th>Nome</th><th class="num">Aplicado</th><th class="num">Atual</th><th class="num">Retorno</th><th><span class="sr">Ações</span></th></tr>` +
    (inv.map((i) => { const g = i.current - i.invested; return `<tr><td class="desc"><strong>${esc(i.name)}</strong><br><small>${i.type}</small></td><td class="num">${brl(i.invested)}</td><td class="num">${brl(i.current)}</td>
      <td class="num ${g >= 0 ? 'pos' : 'neg'}">${g >= 0 ? '+' : ''}${pct(g, i.invested).toFixed(1)}%</td>
      ${acts(ib('edit', 'Editar', `data-act="edit-inv" data-id="${i.id}"`), ib('trash', 'Excluir', `data-act="del-inv" data-id="${i.id}"`, 'del'))}</tr>`; }).join('') || empty(5, '<strong>Nenhum investimento</strong>Registre o valor aplicado e o valor atual para acompanhar a rentabilidade.'));
  draw('ch-inv', { type: 'doughnut', data: { labels: [...TIPOS_INV, 'Cofrinhos'], datasets: [{ data: [...TIPOS_INV.map((t) => inv.filter((i) => i.type === t).reduce((a, i) => a + i.current, 0)), Math.max(pg, 0)], backgroundColor: COLORS }] },
    options: { plugins: { tooltip: { callbacks: { label: (c) => `${c.label}: ${brl(c.parsed)}` } } } } });
}
function editInvestment(id) {
  const i = state.investments.find((x) => x.id === id) || { date: today() };
  openForm(id ? 'Editar investimento' : 'Novo investimento', [
    { name: 'name', label: 'Nome (ex.: Tesouro Selic)', type: 'text', required: true },
    { name: 'type', label: 'Tipo', type: 'select', options: TIPOS_INV },
    { name: 'invested', label: 'Valor aplicado (R$)', type: 'number', required: true },
    { name: 'current', label: 'Valor atual (R$)', type: 'number', required: true },
    { name: 'date', label: 'Data da aplicação', type: 'date', required: true },
  ], i, (d) => {
    const item = { id: id || uid(), ...d };
    state.investments = id ? state.investments.map((x) => (x.id === id ? item : x)) : [...state.investments, item];
    save();
  });
}

/* ---------- 9. RELATÓRIOS COM FILTRO POR PERÍODO ---------- */
const reportList = () => state.transactions.filter((t) => t.date >= $('#r-from').value && t.date <= $('#r-to').value
  && (!$('#r-cat-f').value || t.category === $('#r-cat-f').value) && (!$('#r-status').value || status(t) === $('#r-status').value));
function renderReports() {
  const list = reportList(), rec = sum(list, 'receita'), des = sum(list, 'despesa');
  $('#r-cards').innerHTML = card('Receitas no período', brl(rec), 'pos') + card('Despesas no período', brl(des), 'neg') + card('Resultado', brl(rec - des), rec - des >= 0 ? 'pos' : 'neg') + card('Em aberto', brl(list.filter((t) => ['pendente', 'proximo', 'vencido'].includes(status(t))).reduce((a, t) => a + t.amount, 0)), 'warn');
  const months = [...new Set(list.map((t) => monthOf(t.date)))].sort();
  draw('ch-rep', { type: 'bar', data: { labels: months.map(monthLabel), datasets: [
    { label: 'Receitas', data: months.map((m) => sum(list.filter((t) => monthOf(t.date) === m), 'receita')), backgroundColor: '#138a63' },
    { label: 'Despesas', data: months.map((m) => sum(list.filter((t) => monthOf(t.date) === m), 'despesa')), backgroundColor: '#d6455d' }] },
    options: { scales: { y: money }, ...tip } });
  const rows = CATS_DESPESA.map((c) => [c, list.filter((t) => t.type === 'despesa' && t.category === c).reduce((a, t) => a + t.amount, 0)]).filter((r) => r[1] > 0).sort((a, b) => b[1] - a[1]);
  $('#r-cat').innerHTML = `<tr><th>Categoria</th><th class="num">Total</th><th class="num">%</th></tr>` +
    (rows.map(([c, v]) => `<tr><td>${c}</td><td class="num">${brl(v)}</td><td class="num">${pct(v, des).toFixed(1)}%</td></tr>`).join('') || empty(3, 'Sem despesas no período.'));
}
/** Exporta o período filtrado para CSV (abre no Excel; separador ;). */
function exportCsv() {
  const lines = [['Data', 'Descrição', 'Categoria', 'Tipo', 'Vencimento', 'Status', 'Pagamento', 'Valor'], ...reportList().sort((a, b) => a.date.localeCompare(b.date))
    .map((t) => [fmtDate(t.date), t.desc, t.category, t.kind, t.type === 'despesa' ? fmtDate(t.due || t.date) : '', STATUS[status(t)] || '', t.paidDate ? fmtDate(t.paidDate) : '', (t.type === 'receita' ? '' : '-') + t.amount.toFixed(2).replace('.', ',')])];
  const csv = '\ufeff' + lines.map((l) => l.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(';')).join('\n');
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(new Blob([csv], { type: 'text/csv' })), download: 'relatorio.csv' });
  a.click(); URL.revokeObjectURL(a.href);
}

/* ---------- 10. NAVEGAÇÃO, EVENTOS E DADOS DE EXEMPLO ---------- */
const TITLES = { dashboard: 'Painel', transactions: 'Transações', debts: 'Dívidas', payments: 'Contas a pagar', recurring: 'Parcelas e recorrências', budget: 'Orçamento', goals: 'Metas de economia', investments: 'Investimentos', reports: 'Relatórios' };
/** Linha de apoio sob o título de cada tela. */
const SUBTITLES = {
  dashboard: 'Saldo, previsão de caixa e como o mês está indo', transactions: 'Receitas e despesas do mês selecionado',
  payments: 'O que falta pagar e o que ainda vai entrar', recurring: 'Compras parceladas, assinaturas e contas fixas',
  debts: 'Saldo devedor, juros e plano de quitação', budget: 'Limite de gasto por categoria', goals: 'Quanto guardar e até quando',
  investments: 'Cofrinhos e aplicações: quanto guardou e quanto rendeu', reports: 'Resultado por período e por categoria',
  calendar: 'Compromissos, tarefas e contas no mesmo calendário', tasks: 'O que fazer, com prazo e prioridade',
  projects: 'Projetos agrupados por área da vida', notes: 'Ideias e anotações, com etiquetas',
};
const MONTH_VIEWS = ['dashboard', 'transactions', 'budget'];
function showView(v) {
  const changed = currentView() !== v;
  document.querySelectorAll('.view').forEach((s) => (s.hidden = s.id !== 'view-' + v));
  document.querySelectorAll('#nav button, #tabbar [data-view]').forEach((b) => { const on = b.dataset.view === v; b.classList.toggle('on', on); on ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current'); });
  $('#title').textContent = TITLES[v]; document.title = `${TITLES[v]} · Monevo`;
  $('#subtitle').textContent = v === 'today' ? new Date().toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' }) : SUBTITLES[v] || '';
  $('.top .mpick').hidden = !MONTH_VIEWS.includes(v);
  if (changed) scrollTo({ top: 0 });
  renderAll();
}
const currentView = () => document.querySelector('#nav .on')?.dataset.view || 'today';
function renderAll() {
  ({ dashboard: renderDashboard, transactions: renderTransactions, budget: renderBudget, goals: renderGoals, investments: renderInvestments, reports: renderReports, recurring: renderRecurring, payments: renderPayments, debts: () => typeof renderDebts === 'function' && renderDebts(), ...(typeof LIFE_RENDER !== 'undefined' ? LIFE_RENDER : {}) })[currentView()]();
  renderAlerts(); updateBell();
}

/** Gera 6 meses de lançamentos fictícios para testar o sistema. */
function seed() {
  const ym = today().slice(0, 7), tx = [];
  for (let i = -5; i <= 0; i++) {
    const m = addMonths(ym, i), r = (min, max) => Math.round(min + Math.random() * (max - min));
    const add = (kind, desc, amount, category, day) => tx.push({ id: uid(), kind, type: kind === 'Renda' ? 'receita' : 'despesa', desc, amount, category, date: `${m}-${pad(day)}`, due: `${m}-${pad(day)}`, paid: i < 0 || day <= new Date().getDate(), paidDate: `${m}-${pad(day)}` });
    add('Renda', 'Salário', 5200, 'Salário', 5); if (i % 2) add('Renda', 'Projeto freelance', r(600, 1500), 'Freelance', 18);
    add('Gasto fixo', 'Aluguel', 1500, 'Moradia', 10); add('Gasto fixo', 'Internet e celular', 180, 'Contas', 12); add('Gasto fixo', 'Plano de saúde', 420, 'Saúde', 15);
    add('Gasto variável', 'Supermercado', r(700, 1000), 'Alimentação', 8); add('Gasto variável', 'Combustível', r(250, 400), 'Transporte', 14);
    add('Gasto variável', 'Cinema e restaurantes', r(150, 450), 'Lazer', 20); add('Gasto variável', 'Compras diversas', r(100, 500), 'Compras', 22);
  }
  state = { debts: state.debts, debtPlan: state.debtPlan, tasks: state.tasks, events: state.events, notes: state.notes, projects: state.projects, areas: state.areas, transactions: tx, budgets: { Moradia: 1600, Alimentação: 900, Transporte: 350, Lazer: 300, Compras: 300, Saúde: 450, Contas: 200 },
    goals: [{ id: uid(), name: 'Reserva de emergência', target: 20000, saved: 6500, deadline: `${+ym.slice(0, 4) + 1}-12-31` }],
    investments: [{ id: uid(), name: 'Tesouro Selic', type: 'Renda fixa', invested: 6000, current: 6420, date: `${ym}-01` }, { id: uid(), name: 'ETF de índice', type: 'Ações', invested: 3000, current: 3310, date: `${ym}-01` }],
    piggies: [{ id: uid(), name: 'Reserva de emergência', bank: 'Cofrinho do banco', rate: '100% do CDI', goal: 10000, created: `${ym}-01`, moves: [
      { id: uid(), date: `${ym}-01`, kind: 'in', amount: 3000, note: 'Saldo inicial' }, { id: uid(), date: `${ym}-05`, kind: 'in', amount: 500, note: '' }, { id: uid(), date: `${ym}-10`, kind: 'yield', amount: 31.4, note: '' }] }] };
  save();
}

document.addEventListener('DOMContentLoaded', () => {
  $('#month').value = today().slice(0, 7);
  $('#r-from').value = addMonths(today().slice(0, 7), -5) + '-01';
  $('#r-to').value = today();
  const catOpts = '<option value="">Todas as categorias</option>' + catList().map((c) => `<option>${c}</option>`).join('');
  $('#f-cat').innerHTML = catOpts; $('#r-cat-f').innerHTML = catOpts;

  document.addEventListener('click', (e) => { const b = e.target.closest('#nav [data-view], #tabbar [data-view], [data-goto]'); if (b) showView(b.dataset.view || b.dataset.goto); });
  ['#month', '#cmp-month', '#f-search', '#f-kind', '#f-cat', '#f-all', '#r-from', '#r-to', '#r-cat-f', '#r-status', '#f-status', '#f-from', '#f-to'].forEach((s) => $(s).addEventListener('input', renderAll));
  $('#add-tx').onclick = () => editTransaction();
  $('#add-goal').onclick = () => editGoal();
  $('#add-inv').onclick = () => editInvestment();
  $('#r-csv').onclick = exportCsv;
  $('#btn-seed').onclick = async () => { if (!state.transactions.length || await ask('Isso substitui lançamentos, orçamentos, metas e investimentos pelos de exemplo (dívidas, tarefas e notas são mantidas). Continuar?', 'Substituir')) { seed(); byId('settings')?.close(); toast('Dados de exemplo carregados'); } };
  $('#btn-clear').onclick = async () => { if (await ask('Apagar TODOS os dados deste navegador (lançamentos, tarefas, notas, dívidas e o resto)? Não dá para desfazer.', 'Apagar tudo')) { state = { transactions: [], budgets: {}, goals: [], investments: [], piggies: [] }; save(); byId('settings')?.close(); toast('Todos os dados foram apagados', 'warn'); } };

  // Limites do orçamento (campo editável na tabela)
  $('#bud-table').addEventListener('change', (e) => { if (e.target.dataset.bud) { state.budgets[e.target.dataset.bud] = Math.max(+e.target.value || 0, 0); save(); } });

  // Botões de editar/excluir (delegação de eventos)
  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-act]'); if (!b) return;
    const id = b.dataset.id, del = async (key, what) => { const it = state[key].find((x) => x.id === id); if (await ask(`Excluir ${what} “${it?.name || ''}”?`, 'Excluir')) { state[key] = state[key].filter((x) => x.id !== id); save(); toast('Excluído'); } };
    ({ 'edit-tx': () => editTransaction(id), 'del-tx': () => delTx(id), 'pay-tx': () => payTx(id), 'dup-tx': () => dupTx(id), 'edit-rec': () => editRecurring(id), 'del-rec': () => delRec(id), 'edit-goal': () => editGoal(id), 'del-goal': () => del('goals', 'a meta'), 'new-goal': () => editGoal(), 'new-tx': () => editTransaction(),
       aporte: () => addAporte(id), 'edit-inv': () => editInvestment(id), 'del-inv': () => del('investments', 'o investimento') })[b.dataset.act]?.();
  });
  $('#accent').value = prefs.accent;
  $('#accent').addEventListener('input', (e) => { prefs.accent = e.target.value; applyPrefs(); });
  $('#add-rec').onclick = () => editRecurring();
  document.documentElement.dataset.theme = prefs.theme; document.documentElement.style.setProperty('--primary', prefs.accent);
  save(); showView('today');

});
