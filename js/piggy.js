/* =====================================================================
   Cofrinhos (aba Investimentos)
   Dinheiro guardado em cofrinhos, caixinhas e reservas do banco.
   Cada cofrinho tem um extrato de movimentações:
     • in    → guardou dinheiro
     • out   → resgatou
     • yield → rendimento (lançado direto ou ao "Atualizar saldo" com o valor que o banco mostra)
   Saldo = guardado − resgatado + rendimentos.
   ===================================================================== */
const PG_KIND = { in: 'Guardou', out: 'Resgatou', yield: 'Rendimento' };
const piggies = () => (state.piggies ||= []);
const pgFind = (id) => piggies().find((p) => p.id === id);
const pgSum = (p, k) => (p.moves || []).filter((m) => m.kind === k).reduce((a, m) => a + m.amount, 0);
/** Saldo, quanto foi guardado de fato (guardou − resgatou) e quanto rendeu. */
function pgStats(p) {
  const put = pgSum(p, 'in'), out = pgSum(p, 'out'), yld = pgSum(p, 'yield');
  return { bal: put - out + yld, net: put - out, yld };
}
const piggyTotal = () => piggies().reduce((a, p) => a + pgStats(p).bal, 0);
const piggyYield = () => piggies().reduce((a, p) => a + pgStats(p).yld, 0);
const pgRound = (n) => Math.round(n * 100) / 100;

/* ---------- Ligação com as Transações ----------
   Guardar cria uma despesa "Cofrinho" (sai do saldo) e Resgatar cria uma receita "Cofrinho" (volta para o saldo).
   O lançamento guarda pgId/pgMv; a movimentação guarda txId. O lançamento manda: se for editado,
   a movimentação acompanha (valor, data e direção); se for excluído, a movimentação some junto. */
const PG_CAT = 'Cofrinho';
function pgTxFor(p, m) {
  const out = m.kind === 'out';
  return { id: uid(), kind: out ? 'Renda' : 'Gasto variável', type: out ? 'receita' : 'despesa', category: PG_CAT,
    desc: `${out ? 'Resgate de' : 'Guardado em'} ${p.name}`, amount: m.amount, date: m.date, due: out ? '' : m.date,
    paid: true, paidDate: m.date, pgId: p.id, pgMv: m.id };
}
function pgLinkTx(p, m) { const t = pgTxFor(p, m); m.txId = t.id; state.transactions.push(t); return t; }
/** Chamado em todo save(): mantém cofrinhos e lançamentos ligados em sincronia. */
function pgReconcile() {
  const byId = new Map(state.transactions.map((t) => [t.id, t]));
  piggies().forEach((p) => {
    p.moves = (p.moves || []).filter((m) => {
      if (!m.txId) return true;
      const t = byId.get(m.txId);
      if (!t) return false;                                   // lançamento excluído: a movimentação vai junto
      m.amount = pgRound(t.amount); m.date = t.date; m.kind = t.type === 'receita' ? 'out' : 'in';
      return true;
    });
  });
  // Lançamento que aponta para cofrinho/movimentação que não existe mais: vira lançamento comum
  const alive = new Set(piggies().flatMap((p) => p.moves.filter((m) => m.txId).map((m) => m.txId)));
  state.transactions.forEach((t) => { if (t.pgMv && !alive.has(t.id)) { delete t.pgId; delete t.pgMv; } });
}

function renderPiggies() {
  const el = byId('piggies'); if (!el) return;
  const list = piggies();
  el.innerHTML = list.map((p) => {
    const s = pgStats(p), last = [...(p.moves || [])].sort((a, b) => b.date.localeCompare(a.date))[0];
    const goal = p.goal > 0 ? `${bar(pct(s.bal, p.goal))}<div class="goal-meta"><small>${pct(s.bal, p.goal).toFixed(0)}% da meta de ${brl(p.goal)}</small><small>${s.bal < p.goal ? 'faltam ' + brl(p.goal - s.bal) : 'Meta alcançada'}</small></div>` : '';
    return `<div class="card piggy">
      <div class="pg-h"><span class="pg-ic" aria-hidden="true">${icon('piggy')}</span><div><small>${esc(p.name)}</small>${p.bank || p.rate ? `<span class="pg-sub">${esc([p.bank, p.rate].filter(Boolean).join(' · '))}</span>` : ''}</div></div>
      <strong>${brl(s.bal)}</strong>
      <div class="pg-meta"><small>Guardado ${brl(s.net)}</small><small class="${s.yld >= 0 ? 'pos' : 'neg'}">Rendeu ${s.yld >= 0 ? '+' : '−'}${brl(Math.abs(s.yld))}</small></div>
      ${goal}
      ${last ? `<small class="pg-last">Última movimentação: ${PG_KIND[last.kind].toLowerCase()} ${brl(last.amount)} em ${fmtShort(last.date)}</small>` : '<small class="pg-last">Sem movimentações ainda</small>'}
      <div class="card-acts">
        <button class="mini go" type="button" data-pg="in" data-id="${p.id}">${icon('plus')}Guardar</button>
        <button class="mini" type="button" data-pg="out" data-id="${p.id}"${s.bal > 0 ? '' : ' disabled'}>${icon('minus')}Resgatar</button>
        <button class="mini" type="button" data-pg="sync" data-id="${p.id}" title="Informe o saldo que o banco mostra; a diferença vira rendimento">${icon('trend')}Atualizar saldo</button>
        <span style="flex:1"></span>
        ${ib('history', 'Extrato', `data-pg="log" data-id="${p.id}"`)}${ib('edit', 'Editar cofrinho', `data-pg="edit" data-id="${p.id}"`)}${ib('trash', 'Excluir cofrinho', `data-pg="del" data-id="${p.id}"`, 'del')}
      </div></div>`;
  }).join('') || `<div class="card empty-card"><strong>Nenhum cofrinho ainda</strong><p class="hint">Cadastre seus cofrinhos e caixinhas do banco, registre o que guarda e resgata e acompanhe quanto rendeu.</p><button class="btn" type="button" data-pg="new">${icon('plus')}Criar cofrinho</button></div>`;
}

function editPiggy(id) {
  const p = pgFind(id);
  const fields = [
    { name: 'name', label: 'Nome (ex.: Reserva de emergência)', type: 'text', required: true },
    { name: 'bank', label: 'Banco ou app (opcional)', type: 'text' },
    { name: 'rate', label: 'Rendimento (opcional, ex.: 100% do CDI)', type: 'text' },
    { name: 'goal', label: 'Meta (R$, opcional)', type: 'number', zero: true },
  ];
  if (!p) fields.push({ name: 'start', label: 'Quanto já tem guardado hoje (R$, opcional)', type: 'number', zero: true });
  openForm(p ? 'Editar cofrinho' : 'Novo cofrinho', fields, p || {}, (d) => {
    if (p) { Object.assign(p, { name: d.name, bank: d.bank, rate: d.rate, goal: d.goal || 0 }); save(); toast('Cofrinho atualizado'); return; }
    const item = { id: uid(), name: d.name, bank: d.bank, rate: d.rate, goal: d.goal || 0, created: today(), moves: [] };
    if (d.start > 0) item.moves.push({ id: uid(), date: today(), kind: 'in', amount: pgRound(d.start), note: 'Saldo inicial' });
    piggies().push(item); save(); toast('Cofrinho criado');
  });
}

const PG_TX_IN = ['Lançar como saída do saldo', 'Não lançar (o dinheiro já saiu do saldo)'];
const PG_TX_OUT = ['Lançar como entrada no saldo', 'Não lançar'];
/** Guardar ou resgatar. */
function piggyMove(id, kind) {
  const p = pgFind(id); if (!p) return;
  const bal = pgStats(p).bal;
  openForm(`${kind === 'in' ? 'Guardar em' : 'Resgatar de'} “${p.name}”`, [
    { name: 'amount', label: 'Valor (R$)', type: 'number', required: true, cls: 'big',
      check: (v) => (kind === 'out' && +v > pgRound(bal) + 0.001 ? `O saldo do cofrinho é ${brl(bal)}.` : '') },
    { name: 'date', label: 'Data', type: 'date', required: true },
    { name: 'note', label: 'Observação (opcional)', type: 'text' },
    { name: 'tx', label: 'Nas Transações', type: 'select', options: kind === 'in' ? PG_TX_IN : PG_TX_OUT },
  ], { date: today(), tx: (kind === 'in' ? PG_TX_IN : PG_TX_OUT)[0] }, (d) => {
    const m = { id: uid(), date: d.date, kind, amount: pgRound(d.amount), note: d.note };
    (p.moves ||= []).push(m);
    const linked = d.tx.startsWith('Lançar');
    if (linked) pgLinkTx(p, m);
    save(); toast(`${brl(d.amount)} ${kind === 'in' ? 'guardados' : 'resgatados'}${linked ? (kind === 'in' ? ' · saiu do saldo' : ' · voltou para o saldo') : ''}`);
  });
}

/** Atualizar saldo: o usuário informa o saldo que o banco mostra; a diferença vira rendimento. */
function piggySync(id) {
  const p = pgFind(id); if (!p) return;
  const bal = pgStats(p).bal;
  openForm(`Atualizar saldo de “${p.name}”`, [
    { name: 'now', label: `Saldo que o banco mostra hoje (R$) · no Monevo: ${brl(bal)}`, type: 'number', required: true, zero: true, cls: 'big',
      check: (v) => (Math.abs(pgRound(+v - bal)) < 0.005 ? 'É o mesmo saldo que já está registrado.' : '') },
    { name: 'date', label: 'Data', type: 'date', required: true },
  ], { date: today() }, (d) => {
    const diff = pgRound(d.now - bal);
    // Rendimento positivo, ou ajuste negativo (ex.: imposto/IOF descontado)
    (p.moves ||= []).push({ id: uid(), date: d.date, kind: 'yield', amount: diff, note: diff >= 0 ? '' : 'Ajuste de saldo' });
    save(); toast(diff >= 0 ? `Rendimento de ${brl(diff)} registrado` : `Ajuste de ${brl(diff)} registrado`);
  });
}

/** Extrato do cofrinho, com exclusão de movimentações lançadas por engano. */
function piggyLog(id) {
  const p = pgFind(id); if (!p) return;
  const dlg = byId('modal'), form = byId('modal-form');
  const draw = () => {
    const mv = [...(p.moves || [])].sort((a, b) => b.date.localeCompare(a.date) || String(b.id).localeCompare(String(a.id)));
    const sign = (m) => (m.kind === 'out' || m.amount < 0 ? '−' : '+');
    form.innerHTML = `<p class="hint">Saldo: <b>${brl(pgStats(p).bal)}</b></p><div class="scroll"><table class="pg-log">
      <tr><th>Data</th><th>Movimentação</th><th class="num">Valor</th><th><span class="sr">Ações</span></th></tr>
      ${mv.map((m) => `<tr><td>${fmtShort(m.date)}</td><td class="desc"><strong>${m.kind === 'yield' && m.amount < 0 ? 'Ajuste' : PG_KIND[m.kind]}</strong>${m.note ? `<br><small>${esc(m.note)}</small>` : ''}${m.kind === 'yield' ? '' : m.txId ? `<br><small class="pg-linked">${icon('swap')}Nas Transações</small>` : `<br><button type="button" class="pg-link" data-pg-tx="${m.id}">${icon('swap')}Lançar nas Transações</button>`}</td>
        <td class="num ${m.kind === 'out' || m.amount < 0 ? 'neg' : 'pos'}">${sign(m)} ${brl(Math.abs(m.amount))}</td>
        ${acts(ib('trash', 'Excluir movimentação', `data-pg-mv="${m.id}"`, 'del'))}</tr>`).join('') || `<tr><td colspan="4" class="empty">Nenhuma movimentação ainda.</td></tr>`}
    </table></div><div class="actions"><button class="btn">Fechar</button></div>`;
  };
  byId('modal-title').textContent = `Extrato · ${p.name}`; form.className = 'pg-log-form';
  draw();
  form.onsubmit = (e) => { e.preventDefault(); dlg.close(); };
  form.onclick = async (e) => {
    const l = e.target.closest('[data-pg-tx]');
    if (l) { const m = p.moves.find((x) => x.id === l.dataset.pgTx); if (m && !m.txId) { pgLinkTx(p, m); save(); draw(); toast(m.kind === 'in' ? 'Lançado como saída do saldo' : 'Lançado como entrada no saldo'); } return; }
    const b = e.target.closest('[data-pg-mv]'); if (!b) return;
    const m = p.moves.find((x) => x.id === b.dataset.pgMv);
    if (!(await ask(`Excluir esta movimentação? O saldo do cofrinho será recalculado${m?.txId ? ' e o lançamento nas Transações também será excluído' : ''}.`, 'Excluir'))) return;
    p.moves = p.moves.filter((x) => x.id !== b.dataset.pgMv);
    if (m?.txId) state.transactions = state.transactions.filter((t) => t.id !== m.txId);
    save(); draw();
  };
  if (!dlg.open) dlg.showModal();
}

document.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-pg]'); if (!b) return;
  const id = b.dataset.id, act = b.dataset.pg;
  if (act === 'new') return editPiggy();
  if (act === 'edit') return editPiggy(id);
  if (act === 'in' || act === 'out') return piggyMove(id, act);
  if (act === 'sync') return piggySync(id);
  if (act === 'log') return piggyLog(id);
  if (act === 'del') {
    const p = pgFind(id); if (!p) return;
    const bal = pgStats(p).bal;
    const nTx = (p.moves || []).filter((m) => m.txId).length;
    if (await ask(`Excluir o cofrinho “${p.name}”${bal ? ` (saldo de ${brl(bal)})` : ''} e todo o extrato?${nTx ? ` ${plural(nTx, 'lançamento continua', 'lançamentos continuam')} nas Transações.` : ''}`, 'Excluir')) {
      state.piggies = piggies().filter((x) => x.id !== id); save(); toast('Cofrinho excluído');
    }
  }
});
