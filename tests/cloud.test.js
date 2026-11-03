'use strict';
/* Testes da camada de nuvem. Rodam em Node (sem internet) contra um Supabase SIMULADO que imita:
   Auth (cadastro/confirmação/login/recuperação), PostgREST (select/upsert), RLS por usuário e Realtime.
   Uso: node tests/cloud.test.js   (a partir da pasta do projeto) */
const fs = require('fs'), vm = require('vm'), path = require('path');
const root = path.join(__dirname, '..');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const clone = (x) => JSON.parse(JSON.stringify(x));
const jsonb = (v) => (Array.isArray(v) ? v.map(jsonb) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort((a, b) => a.length - b.length || (a < b ? -1 : 1)).map((k) => [k, jsonb(v[k])])) : v); // jsonb reordena chaves

/* ---------- servidor simulado ---------- */
class Server {
  constructor() { this.rows = new Map(); this.users = {}; this.subs = []; this.fail = 0; this.clock = 0; this.mails = []; }
  ts() { return new Date(Date.UTC(2026, 9, 24, 12) + ++this.clock).toISOString().replace('Z', '+00:00'); }
  mine(uid) { return [...this.rows.values()].filter((r) => r.user_id === uid && !r.deleted); }
}
class Query {
  constructor(s, user) { this.s = s; this.user = user; this.f = []; this.op = 'select'; }
  select(c, o) { this.op = 'select'; this.head = o?.head; return this; }
  eq(c, v) { this.f.push((r) => r[c] === v); return this; } gte(c, v) { this.f.push((r) => r[c] >= v); return this; }
  order() { return this; } range(a, b) { this.rg = [a, b]; return this; }
  upsert(rows) { this.op = 'upsert'; this.rows = rows; return this; }
  then(ok, ko) { return this.run().then(ok, ko); }
  async run() {
    const s = this.s; if (s.fail > 0) { s.fail--; return { data: null, error: { message: 'network down' } }; }
    const u = this.user(); if (!u) return { data: null, error: { message: 'JWT required' } };
    if (this.op === 'upsert') {                                              // RLS: with check (user_id = auth.uid())
      if (this.rows.some((r) => r.user_id !== u.id)) return { error: { message: 'new row violates row-level security policy for table "records"' } };
      this.rows.forEach((r) => { const row = { ...clone(r), updated_at: s.ts() }; row.data = jsonb(row.data); s.rows.set(`${r.user_id}|${r.kind}|${r.id}`, row);
        s.subs.filter((x) => x.uid === row.user_id).forEach((x) => setTimeout(() => x.ch.cb({ new: clone(row) }), 0)); });
      return { error: null };
    }
    let rows = [...s.rows.values()].filter((r) => r.user_id === u.id).filter((r) => this.f.every((fn) => fn(r))).sort((a, b) => (a.updated_at < b.updated_at ? -1 : 1));   // RLS: using (...)
    if (this.head) return { count: rows.length, error: null };
    if (this.rg) rows = rows.slice(this.rg[0], this.rg[1] + 1);
    return { data: clone(rows), error: null };
  }
}
function makeClient(server, store) {
  const ls = []; const emit = (ev, ses) => ls.forEach((cb) => cb(ev, ses)); const user = () => store.session?.user;
  const login = (u) => { store.session = { user: { id: u.id, email: u.email } }; emit('SIGNED_IN', store.session); return store.session; };
  return { emit, auth: {
    async signUp({ email, password }) { if (!server.users[email]) server.users[email] = { id: 'u-' + email.split('@')[0], email, password, confirmed: false }; return { data: { user: {}, session: null }, error: null }; },
    async signInWithPassword({ email, password }) { const u = server.users[email]; if (!u || u.password !== password) return { error: { message: 'Invalid login credentials' } }; if (!u.confirmed) return { error: { message: 'Email not confirmed' } }; return { data: { session: login(u) }, error: null }; },
    async signOut() { store.session = null; emit('SIGNED_OUT', null); return { error: null }; },
    async resetPasswordForEmail(email, o) { server.mails.push({ email, redirectTo: o.redirectTo }); return { error: null }; },
    async updateUser({ password }) { Object.values(server.users).find((x) => x.id === user().id).password = password; return { data: { user: store.session.user }, error: null }; },
    onAuthStateChange(cb) { ls.push(cb); setTimeout(() => cb('INITIAL_SESSION', store.session), 0); return { data: {} }; } },
    from: () => new Query(server, user),
    channel(name) { const ch = { cb: null, on(t, c, cb) { this.cb = cb; return this; }, subscribe() { server.subs.push({ ch, uid: user().id }); return this; } }; return ch; },
    removeChannel(ch) { server.subs = server.subs.filter((x) => x.ch !== ch); } };
}

/* ---------- um "aparelho" = navegador com localStorage próprio ---------- */
function device(server, { legacy, store = { session: null }, ask = true } = {}) {
  const mem = {}; if (legacy) mem.caderno_contas_v1 = JSON.stringify(legacy);
  const els = {}; const el = (id) => (els[id] ||= { value: '', hidden: false, textContent: '', className: '', innerHTML: '', checked: false, options: [], classList: { toggle() {} }, addEventListener() {}, insertAdjacentHTML() {} });
  const log = { toasts: [], asks: [] }; let client;
  const ctx = { console, Date, JSON, Blob: class {}, URL, setTimeout, clearTimeout, setInterval: () => 0, clearInterval() {}, addEventListener() {}, history: { replaceState() {} }, location: { origin: 'https://app.vercel.app', pathname: '/' },
    localStorage: { getItem: (k) => (k in mem ? mem[k] : null), setItem: (k, v) => { mem[k] = String(v); }, removeItem: (k) => { delete mem[k]; } }, matchMedia: () => ({ matches: false }),
    document: { addEventListener() {}, hidden: false, querySelector: (s) => (s === '#nav .on' ? { dataset: { view: 'today' } } : el(s)), querySelectorAll: () => [], createElement: () => el('x'), documentElement: { style: { setProperty() {} }, dataset: {} } },
    CADERNO_CONFIG: { SUPABASE_URL: 'https://x.supabase.co', SUPABASE_ANON_KEY: 'anon' }, supabase: { createClient: () => (client = makeClient(server, store)) } };
  vm.createContext(ctx);
  for (const f of ['app', 'debts', 'extras', 'life', 'cloud']) {
    if (f === 'cloud') vm.runInContext("renderAll = () => {}; toast = (m, t) => __log.toasts.push(m); ask = async (m) => { __log.asks.push(m); return __ask.v; };", Object.assign(ctx, { __log: log, __ask: { v: ask } }));
    vm.runInContext(fs.readFileSync(path.join(root, 'js', f + '.js'), 'utf8'), ctx);
  }
  const d = { mem, els, log, store, ctx, el, get client() { return client; }, run: (c) => vm.runInContext(c, ctx), ask: (v) => (ctx.__ask.v = v),
    async boot() { await ctx.cloudInit(); await sleep(60); return d; },
    async login(email, pw) { d.run("__cloud.setMode('login')"); el('#auth-email').value = email; el('#auth-pass').value = pw; await ctx.__cloud.submitAuth(); await sleep(80); return el('#auth-msg').textContent; },
    async flush() { await ctx.__cloud.flush(); await sleep(20); } };
  return d;
}

/* ---------- testes ---------- */
const out = []; const ok = (c, m) => out.push((c ? 'OK   ' : 'FAIL ') + m);
(async () => {
  const S = new Server(), A = await device(S).boot();
  // 1) cadastro, confirmação e login
  const form = async (dev, mode, e, p, p2 = p) => { dev.run(`__cloud.setMode('${mode}')`); dev.el('#auth-email').value = e; dev.el('#auth-pass').value = p; dev.el('#auth-pass2').value = p2; await dev.ctx.__cloud.submitAuth(); await sleep(30); return dev.el('#auth-msg').textContent; };
  ok(!A.el('#auth').hidden, 'sem sessão: tela de login cobre o app');
  ok((await form(A, 'signup', 'ana@mail.com', '123', '123')).includes('8 caracteres'), 'cadastro: senha curta recusada');
  ok((await form(A, 'signup', 'ana@mail.com', 'senha-forte-1', 'outra-coisa')).includes('não conferem'), 'cadastro: senhas diferentes recusadas');
  ok((await form(A, 'signup', 'email-invalido', 'senha-forte-1')).includes('e-mail válido'), 'cadastro: e-mail inválido recusado');
  ok((await form(A, 'signup', 'ana@mail.com', 'senha-forte-1')).includes('confirmação'), 'cadastro: pede confirmação por e-mail');
  ok((await A.login('ana@mail.com', 'senha-forte-1')).includes('Confirme seu e-mail'), 'login antes de confirmar é barrado');
  S.users['ana@mail.com'].confirmed = true;
  ok((await A.login('ana@mail.com', 'errada!!')).includes('incorretos'), 'login: senha errada');
  await A.login('ana@mail.com', 'senha-forte-1');
  ok(A.ctx.__cloud.me?.email === 'ana@mail.com' && A.el('#auth').hidden, 'login correto: entra no app');
  ok(A.run('KEY') === 'caderno_u_u-ana', 'dados em cache por usuário (KEY própria)');

  // 2) persistência + salvamento automático
  A.run("state.transactions.push({id:'t1',type:'despesa',kind:'Gasto fixo',desc:'Aluguel',amount:1500,category:'Moradia',date:'2026-10-05',due:'2026-10-05',paid:true,paidDate:'2026-10-05'}); state.budgets.Moradia = 1600; save();");
  ok(A.el('#sync-status').textContent.includes('Salvando'), 'status "Salvando…" logo após editar');
  await sleep(900);
  ok(S.mine('u-ana').some((r) => r.kind === 'transactions' && r.id === 't1') && S.mine('u-ana').some((r) => r.kind === 'budgets'), 'salvamento automático gravou lançamento e orçamento no banco');
  ok(A.el('#sync-status').textContent.includes('Salvo na nuvem'), 'status "Salvo na nuvem às HH:MM" (confirmação)');
  const A2 = await device(S, { store: A.store }).boot();          // "recarregar a página": mesma sessão, outro navegador vazio de cache
  ok(A2.run("state.transactions.some(t => t.id==='t1') && state.budgets.Moradia===1600"), 'persistência: após recarregar, dados voltam da nuvem');

  // 3) sincronização entre aparelhos (pull + realtime)
  const B = await device(S).boot(); await B.login('ana@mail.com', 'senha-forte-1');
  ok(B.run("state.transactions.length===1 && state.transactions[0].desc==='Aluguel'"), 'aparelho B recebeu os dados no login');
  A.run("state.transactions[0].amount = 1650; save();"); await sleep(1000);
  ok(B.run('state.transactions[0].amount') === 1650, 'realtime: edição no A aparece no B');
  A.run("state.transactions.push({id:'t2',type:'receita',kind:'Renda',desc:'Salário',amount:880,category:'Salário',date:'2026-10-30',paid:false}); save();"); await sleep(1000);
  ok(B.run("state.transactions.some(t => t.id==='t2' && t.paid===false)"), 'receita futura ("a receber") sincronizada');
  A.run("state.transactions = state.transactions.filter(t => t.id !== 't1'); save();"); await sleep(1000);
  ok(!B.run("state.transactions.some(t => t.id==='t1')") && [...S.rows.values()].find((r) => r.id === 't1').deleted, 'exclusão propagada (tombstone) para o outro aparelho');

  // 4) RLS: isolamento entre usuários
  S.users['bia@mail.com'] = { id: 'u-bia', email: 'bia@mail.com', password: 'senha-forte-2', confirmed: true };
  const C = await device(S).boot(); await C.login('bia@mail.com', 'senha-forte-2');
  ok(C.run('state.transactions.length') === 0, 'outro usuário não enxerga dados da Ana');
  const sel = await C.client.from('records').select('*'); ok(sel.data.every((r) => r.user_id === 'u-bia'), 'consulta direta só devolve linhas do próprio usuário');
  const hack = await C.client.from('records').upsert([{ user_id: 'u-ana', kind: 'notes', id: 'invasao', data: {} }]);
  ok(/row-level security/.test(hack.error?.message) && !S.rows.has('u-ana|notes|invasao'), 'escrita na conta de outro usuário é bloqueada pelo RLS');
  const anon = device(S); const none = await anon.boot().then(() => makeClient(S, { session: null }).from('records').select('*')); ok(!!none.error, 'sem login nada é acessível');

  // 5) migração do localStorage
  const legacy = { transactions: [{ id: 'old1', type: 'despesa', kind: 'Gasto fixo', desc: 'Antigo', amount: 50, category: 'Contas', date: '2026-01-01' }, { id: 'old2', type: 'receita', kind: 'Renda', desc: 'Salário velho', amount: 900, category: 'Salário', date: '2026-01-05' }], budgets: { Lazer: 200 }, goals: [{ id: 'g1', name: 'Viagem', target: 5000, saved: 100 }], investments: [] };
  S.users['caio@mail.com'] = { id: 'u-caio', email: 'caio@mail.com', password: 'senha-forte-3', confirmed: true };
  const D = await device(S, { legacy }).boot();
  ok(D.run('state.transactions.length') === 0 && D.run('KEY') === 'caderno_anon_tmp', 'antes do login, dados locais antigos não aparecem nem são gravados');
  await D.login('caio@mail.com', 'senha-forte-3'); await sleep(200);
  ok(D.log.asks.some((m) => m.includes('4 registros')), 'pergunta antes de importar (mostra a contagem): ' + D.log.asks[0]);
  ok(S.mine('u-caio').length === 4, '4 registros migrados para a nuvem (2 lançamentos, 1 meta, 1 orçamento)');
  ok(D.mem['caderno_migrated_u-caio'] === 'ok' && JSON.parse(D.mem.caderno_contas_v1).transactions.length === 2 && !!D.mem.caderno_pre_migracao, 'migração conferida; dados locais originais e cópia de segurança preservados');
  const asksBefore = D.log.asks.length; await D.ctx.__cloud.logout(); await D.login('caio@mail.com', 'senha-forte-3'); await sleep(100);
  ok(D.log.asks.length === asksBefore && S.mine('u-caio').length === 4, 'novo login no mesmo aparelho não repete nem duplica a migração');
  ok(D.run('state.transactions.length') === 2, 'dados voltam da nuvem após sair e entrar');
  // dados locais do navegador NÃO vão para outra conta sem confirmação
  S.users['duda@mail.com'] = { id: 'u-duda', email: 'duda@mail.com', password: 'senha-forte-4', confirmed: true };
  const E = await device(S, { legacy, ask: false }).boot(); await E.login('duda@mail.com', 'senha-forte-4'); await sleep(150);
  ok(S.mine('u-duda').length === 0 && E.mem['caderno_migrated_u-duda'] === 'ignorado' && E.run('state.transactions.length') === 0, 'recusar a importação: nada é enviado e nada é apagado');

  // 6) erros de rede: nenhum dado se perde e o app se recupera
  A.run("state.transactions.push({id:'t3',type:'despesa',kind:'Gasto variável',desc:'Mercado',amount:300,category:'Alimentação',date:'2026-10-24'}); save();");
  S.fail = 3; await A.flush();
  ok(A.ctx.__cloud.failN === 1 && A.el('#sync-status').textContent.includes('Erro') && A.log.toasts.some((m) => m.includes('Não foi possível salvar')), 'falha de rede: status de erro + aviso ao usuário');
  ok(JSON.parse(A.mem['caderno_u_u-ana']).transactions.some((t) => t.id === 't3') && !S.rows.has('u-ana|transactions|t3'), 'durante a falha o dado fica salvo no aparelho (e ainda não na nuvem)');
  S.fail = 0; await A.flush();
  ok(S.rows.has('u-ana|transactions|t3') && A.ctx.__cloud.failN === 0 && A.log.toasts.some((m) => m.includes('sincronizadas')), 'conexão volta: reenvio automático + confirmação');

  // 7) conflito: edição local pendente não é sobrescrita por pull
  B.run("state.transactions.find(t => t.id==='t3').amount = 111;");                  // B editou e ainda não enviou
  A.run("state.transactions.find(t => t.id==='t3').amount = 999; save();"); await sleep(900);
  ok(B.run("state.transactions.find(t => t.id==='t3').amount") === 111, 'edição local pendente é preservada ao receber dados remotos');
  B.run('save()'); await sleep(900); ok(S.rows.get('u-ana|transactions|t3').data.amount === 111, 'e é enviada em seguida (última edição vence)');

  // 8) recorrência sem duplicar entre aparelhos
  A.run("state.recurring.push({id:'rc1',mode:'Assinatura',desc:'Streaming',amount:40,category:'Lazer',start:'2026-09-10',count:0,skip:[]}); save();"); await sleep(1000);
  await B.ctx.__cloud.pull(); B.run('save()'); await sleep(900); await A.ctx.__cloud.pull();
  const dup = (dv) => dv.run("state.transactions.filter(t => t.ruleId==='rc1').map(t => t.id).sort().join()");
  ok(dup(A) === dup(B) && S.mine('u-ana').filter((r) => r.data.ruleId === 'rc1').length === dup(A).split(',').length, 'recorrência gerada nos dois aparelhos não duplica (ids determinísticos): ' + dup(A).split(',').length + ' meses');

  // 9) importar/exportar backup continuam funcionando e sincronizam
  await A.ctx.importBackup({ text: async () => JSON.stringify({ state: { transactions: [{ id: 'bk1', type: 'receita', kind: 'Renda', desc: 'Backup', amount: 10, category: 'Outros', date: '2026-10-01' }], budgets: {}, goals: [], investments: [] } }) }); await sleep(1000);
  ok(S.mine('u-ana').filter((r) => r.kind === 'transactions').length === 1 && B.run("state.transactions.length") === 1, 'importar backup substitui os dados e propaga para a nuvem e para o outro aparelho');

  // 10) recuperação de senha
  const R = await device(S).boot(); R.run("__cloud.setMode('forgot')"); R.el('#auth-email').value = 'ana@mail.com'; await R.ctx.__cloud.submitAuth(); await sleep(30);
  ok(S.mails.at(-1)?.redirectTo === 'https://app.vercel.app/' && R.el('#auth-msg').textContent.includes('enviamos um link'), 'recuperação: e-mail com link enviado (redirectTo correto, sem revelar se o e-mail existe)');
  R.store.session = { user: { id: 'u-ana', email: 'ana@mail.com' } };                 // o link do e-mail entrega uma sessão temporária
  R.client.emit('PASSWORD_RECOVERY', R.store.session); R.client.emit('SIGNED_IN', R.store.session); await sleep(20);
  ok(R.ctx.__cloud.me === null, 'durante a recuperação o app não abre antes de definir a nova senha');
  ok(!R.el('#auth').hidden && R.el('#auth-submit').textContent.includes('nova senha'), 'link do e-mail abre o formulário de nova senha');
  R.el('#auth-pass').value = 'curta'; R.el('#auth-pass2').value = 'curta'; await R.ctx.__cloud.submitAuth(); ok(R.el('#auth-msg').textContent.includes('8 caracteres'), 'nova senha fraca recusada');
  R.el('#auth-pass').value = 'nova-senha-123'; R.el('#auth-pass2').value = 'nova-senha-123'; await R.ctx.__cloud.submitAuth(); await sleep(100);
  ok(S.users['ana@mail.com'].password === 'nova-senha-123' && R.ctx.__cloud.me?.email === 'ana@mail.com', 'senha redefinida e usuário entra no app');

  // 11) logout limpa dados do aparelho
  const keyBefore = 'caderno_u_u-ana'; await A.ctx.__cloud.logout();
  ok(!(keyBefore in A.mem) && !A.mem['caderno_snap_u-ana'] && A.run('state.transactions.length') === 0 && !A.el('#auth').hidden, 'sair: cache do usuário removido do aparelho e tela de login volta');

  console.log(out.join('\n')); const bad = out.filter((l) => l.startsWith('FAIL')).length;
  console.log(bad ? `\n${bad} FALHA(S)` : `\nTODOS OS ${out.length} TESTES PASSARAM`); process.exit(bad ? 1 : 0);
})().catch((e) => { console.log(out.join('\n')); console.error('ERRO NO TESTE:', e); process.exit(1); });
