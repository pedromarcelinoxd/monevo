'use strict';
/* =====================================================================
   cloud.js – Supabase (Auth + PostgreSQL com RLS). Carregado POR ÚLTIMO.
   • Sem config (js/config.js vazio) o app segue 100% local, como antes.
   • Com config: login obrigatório; cada registro vira uma linha em public.records
     (isolada por RLS). O app continua usando `state` + localStorage como cache e
     enviamos só as diferenças (diff) com salvamento automático, retry e tombstones.
   • Só a chave pública (anon) é usada aqui. NUNCA coloque a service_role no frontend.
   ===================================================================== */
(() => {
  const CFG = typeof MONEVO_CONFIG !== 'undefined' ? MONEVO_CONFIG : {};
  const CFG_SET = !!(CFG.SUPABASE_URL && CFG.SUPABASE_ANON_KEY), CLOUD_ON = CFG_SET && typeof supabase !== 'undefined';
  const LEGACY_KEY = 'caderno_contas_v1';
  const LIST_KEYS = ['transactions', 'goals', 'investments', 'piggies', 'debts', 'recurring', 'tasks', 'events', 'notes', 'projects', 'areas'];
  const OBJ_KEYS = ['budgets', 'debtPlan'];                       // objetos únicos → id fixo "main"
  const emptyState = () => ({ transactions: [], budgets: {}, goals: [], investments: [] });
  const jget = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
  const offline = () => typeof navigator !== 'undefined' && navigator.onLine === false;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const stable = (v) => JSON.stringify(v, (k, x) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.keys(x).sort().map((y) => [y, x[y]])) : x));
  const hash = (s) => { let a = 0xdeadbeef, b = 0x41c6ce57; for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); } a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909); b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909); return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36) + s.length; };
  const hs = (v) => hash(stable(v));

  let sb = null, me = null, snap = {}, cursor = '', dirty = false, busy = false, failN = 0, chan = null, lastOk = null, recovering = false, mode = 'login'; const T = {};

  /* ---------- cache local por usuário (nunca mistura contas no mesmo navegador) ---------- */
  const cache = () => { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* cota cheia: a nuvem continua valendo */ } };
  const persistSnap = () => localStorage.setItem('caderno_snap_' + me.id, JSON.stringify(snap));
  function persistLocal() { cache(); cloudChanged(); }                // usado pelo debts.js

  /* ---------- status e mensagens ---------- */
  function setStatus(kind) {
    const el = $('#sync-status'); if (!el) return;
    const t = { local: CFG_SET ? 'Nuvem indisponível' : 'Modo local · nuvem não configurada', saving: 'Salvando…',
      ok: 'Salvo na nuvem' + (lastOk ? ' às ' + lastOk.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) : ''),
      error: 'Erro ao salvar · nova tentativa em instantes', offline: 'Sem internet · salvo só neste dispositivo' }[kind];
    el.textContent = t; el.className = kind === 'error' || kind === 'offline' ? 'err' : kind === 'ok' ? 'ok' : '';
  }

  /* ---------- sincronização: estado local → linhas (diff) ---------- */
  function flatten() {
    const m = new Map();
    LIST_KEYS.forEach((k) => (state[k] || []).forEach((it) => { if (!it.id) it.id = uid(); m.set(k + ':' + it.id, { kind: k, id: it.id, data: it }); }));
    OBJ_KEYS.forEach((k) => { if (state[k] && Object.keys(state[k]).length) m.set(k + ':main', { kind: k, id: 'main', data: state[k] }); });
    return m;
  }
  function cloudChanged() {
    if (!me) return; dirty = true; setStatus(offline() ? 'offline' : 'saving');
    clearTimeout(T.d); T.d = setTimeout(flush, 700);                   // salvamento automático (debounce)
  }
  async function flush() {
    if (!me || busy) return; if (offline()) return setStatus('offline');
    busy = true; dirty = false; setStatus('saving');
    try {
      const cur = flatten(), all = [];
      cur.forEach((r, k) => { const h = hs(r.data); if (snap[k] !== h) all.push({ k, h, row: { user_id: me.id, kind: r.kind, id: r.id, data: r.data, deleted: false } }); });
      Object.keys(snap).forEach((k) => { if (!cur.has(k)) { const [kind, ...rest] = k.split(':'); all.push({ k, del: true, row: { user_id: me.id, kind, id: rest.join(':'), data: {}, deleted: true } }); } });  // tombstone
      for (let i = 0; i < all.length; i += 200) {
        const chunk = all.slice(i, i + 200), { error } = await sb.from('records').upsert(chunk.map((x) => x.row), { onConflict: 'user_id,kind,id' });
        if (error) throw error;
        chunk.forEach((x) => (x.del ? delete snap[x.k] : (snap[x.k] = x.h))); persistSnap();
      }
      if (failN) toast('Alterações sincronizadas com a nuvem.'); failN = 0; lastOk = new Date(); setStatus(dirty ? 'saving' : 'ok');
    } catch (e) {
      failN++; setStatus(offline() ? 'offline' : 'error');
      if (failN === 1) toast(`Não foi possível salvar na nuvem (${e.message || 'erro de rede'}). Seus dados continuam neste dispositivo; vamos tentar de novo.`, 'neg');
      clearTimeout(T.r); T.r = setTimeout(flush, Math.min(60000, 3000 * 2 ** (failN - 1)));
    } finally { busy = false; if (dirty) { clearTimeout(T.d); T.d = setTimeout(flush, 150); } }
  }

  /* ---------- sincronização: linhas → estado local ---------- */
  /** Aplica uma linha remota. Edições locais ainda não enviadas têm prioridade (serão enviadas em seguida). */
  function applyRow(r) {
    const isObj = OBJ_KEYS.includes(r.kind); if (!isObj && !LIST_KEYS.includes(r.kind)) return false;
    const k = r.kind + ':' + r.id, list = isObj ? null : (state[r.kind] ||= []), idx = isObj ? -1 : list.findIndex((x) => x.id === r.id), local = isObj ? state[r.kind] : list[idx];
    if (local && Object.keys(local).length && snap[k] !== hs(local)) return false;          // edição local pendente
    if (r.deleted) { if (isObj) state[r.kind] = {}; else if (idx >= 0) list.splice(idx, 1); delete snap[k]; return !!local; }
    const h = hs(r.data); if (snap[k] === h && local) return false;                         // eco do nosso próprio envio
    if (isObj) state[r.kind] = r.data; else if (idx >= 0) list[idx] = r.data; else list.push(r.data);
    snap[k] = h; return true;
  }
  async function pull(full) {
    if (!me) return 0; let from = 0, changed = 0, max = cursor;
    for (;;) {
      let q = sb.from('records').select('kind,id,data,deleted,updated_at').eq('user_id', me.id).order('updated_at', { ascending: true }).range(from, from + 999);
      if (cursor && !full) q = q.gte('updated_at', cursor);
      const { data, error } = await q; if (error) throw error;
      (data || []).forEach((r) => { if (applyRow(r)) changed++; if (r.updated_at > max) max = r.updated_at; });
      if (!data || data.length < 1000) break; from += 1000;
    }
    cursor = max; localStorage.setItem('caderno_cursor_' + me.id, cursor); persistSnap();
    if (changed) { cache(); renderAll(); } return changed;
  }
  function subscribe() {
    unsubscribe();
    chan = sb.channel('records-' + me.id).on('postgres_changes', { event: '*', schema: 'public', table: 'records', filter: 'user_id=eq.' + me.id },
      (p) => { if (p.new?.kind && applyRow(p.new)) { cache(); renderAll(); } }).subscribe();
    T.poll = setInterval(() => pull().catch(() => {}), 45000);                              // reforço caso o realtime caia
  }
  function unsubscribe() { if (chan) sb.removeChannel(chan); chan = null; clearInterval(T.poll); }

  /* ---------- migração segura do localStorage ---------- */
  const countRecs = (s) => LIST_KEYS.reduce((a, k) => a + (Array.isArray(s?.[k]) ? s[k].length : 0), 0) + OBJ_KEYS.filter((k) => s?.[k] && Object.keys(s[k]).length).length;
  async function migrateLegacy() {
    const raw = localStorage.getItem(LEGACY_KEY), flag = 'caderno_migrated_' + me.id; if (!raw || localStorage.getItem(flag)) return;
    let old; try { old = JSON.parse(raw); } catch { return; }
    const n = countRecs(old); if (!n) return localStorage.setItem(flag, 'vazio');
    if (!localStorage.getItem('caderno_pre_migracao')) localStorage.setItem('caderno_pre_migracao', raw);      // cópia de segurança extra
    if (!(await ask(`Encontramos ${n} registros salvos neste navegador (de antes da nuvem). Importar para a sua conta? Nada será apagado deste dispositivo.`, 'Importar'))) return localStorage.setItem(flag, 'ignorado');
    LIST_KEYS.forEach((k) => { const ids = new Set((state[k] ||= []).map((x) => x.id)); (old[k] || []).forEach((x) => { if (!x.id) x.id = uid(); if (!ids.has(x.id)) state[k].push(x); }); });
    OBJ_KEYS.forEach((k) => { if (old[k] && typeof old[k] === 'object') state[k] = { ...old[k], ...(state[k] || {}) }; });   // dados da nuvem têm prioridade
    cache(); await flush(); if (failN) return toast('A importação será concluída quando a conexão voltar.', 'warn');
    const { count, error } = await sb.from('records').select('id', { count: 'exact', head: true }).eq('user_id', me.id);   // confere antes de marcar como feito
    if (error || count < flatten().size) return toast('Não foi possível confirmar a importação; tentaremos de novo no próximo acesso.', 'neg');
    localStorage.setItem(flag, 'ok'); toast(`${n} registros importados para a nuvem.`);
  }

  /* ---------- sessão ---------- */
  async function startSession(user) {
    if (me?.id === user.id || recovering) return;
    me = user; KEY = 'caderno_u_' + user.id; state = Object.assign(emptyState(), jget(KEY, {}));
    snap = jget('caderno_snap_' + user.id, {}); cursor = localStorage.getItem('caderno_cursor_' + user.id) || '';
    $('#auth').hidden = true; $('#acct-email').textContent = user.email || ''; $('#acct-user').hidden = false; renderAll(); setStatus('saving');
    try { await pull(!cursor); await migrateLegacy(); await flush(); } catch (e) { failN++; setStatus('error'); toast('Falha ao carregar da nuvem: ' + (e.message || e), 'neg'); T.r = setTimeout(() => pull().then(flush).catch(() => {}), 5000); }
    const p = state.debtPlan || {}; $('#p-monthly').value = p.monthly || ''; $('#p-strat').value = p.strategy || 'Avalanche';
    cache(); renderAll(); subscribe(); if (!failN) setStatus('ok');
  }
  function endSession(clear) {
    unsubscribe(); clearTimeout(T.d); clearTimeout(T.r);
    if (me && clear) ['caderno_u_', 'caderno_snap_', 'caderno_cursor_'].forEach((p) => localStorage.removeItem(p + me.id));   // não deixa dados no aparelho
    me = null; dirty = false; failN = 0; KEY = 'caderno_anon_tmp'; state = emptyState(); snap = {}; cursor = '';
    $('#acct-user').hidden = true; $('#auth').hidden = false; setMode('login'); renderAll(); setStatus('local');
  }
  async function logout() {
    while (busy) await sleep(100); if (dirty || failN) await flush();
    if (failN && !(await ask('Há alterações que ainda não foram enviadas para a nuvem. Sair mesmo assim? Elas serão perdidas.', 'Sair mesmo assim'))) return;
    const id = me; endSession(true); await sb.auth.signOut(); return id;
  }

  /* ---------- tela de acesso ---------- */
  const TR = { 'Invalid login credentials': 'E-mail ou senha incorretos.', 'Email not confirmed': 'Confirme seu e-mail antes de entrar (veja sua caixa de entrada).', 'User already registered': 'Este e-mail já tem cadastro. Use “Entrar”.',
    'Password should be at least 6 characters': 'A senha precisa ter pelo menos 8 caracteres.', 'New password should be different from the old password.': 'A nova senha deve ser diferente da anterior.' };
  const tr = (m) => TR[m] || (/rate limit|too many/i.test(m || '') ? 'Muitas tentativas. Aguarde um pouco e tente de novo.' : m || 'Erro inesperado. Tente de novo.');
  function authMsg(t, cls) { const m = $('#auth-msg'); m.textContent = t || ''; m.className = 'auth-msg ' + (cls || ''); }
  function setMode(m) {
    mode = m; const L = { login: ['Entrar', 'Entre para acessar seus dados em qualquer dispositivo.'], signup: ['Criar conta', 'Crie sua conta para guardar seus dados na nuvem.'], forgot: ['Enviar link', 'Informe seu e-mail para receber o link de recuperação.'], recovery: ['Salvar nova senha', 'Defina uma nova senha para a sua conta.'] }[m];
    $('#auth-submit').textContent = L[0]; $('#auth-sub').textContent = L[1]; authMsg('');
    $('#auth-email-wrap').hidden = m === 'recovery'; $('#auth-pw-wrap').hidden = m === 'forgot'; $('#auth-pw2-wrap').hidden = !(m === 'signup' || m === 'recovery'); $('#auth-forgot').hidden = m !== 'login';
    $('#auth-tabs').hidden = m === 'recovery' || m === 'forgot'; $('#auth-back').hidden = m !== 'forgot';
    $('#auth-pass').autocomplete = m === 'login' ? 'current-password' : 'new-password';
    ['login', 'signup'].forEach((k) => { const b = document.querySelector(`#auth-tabs [data-mode="${k}"]`); if (b) b.className = k === m ? 'on' : ''; });
  }
  async function submitAuth(e) {
    e?.preventDefault(); const email = $('#auth-email').value.trim(), pw = $('#auth-pass').value, pw2 = $('#auth-pass2').value, btn = $('#auth-submit');
    const back = location.origin + location.pathname; authMsg('');
    if (mode !== 'recovery' && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return authMsg('Informe um e-mail válido.', 'err');
    if (['login', 'signup', 'recovery'].includes(mode) && (mode === 'login' ? !pw : pw.length < 8)) return authMsg(mode === 'login' ? 'Informe a senha.' : 'A senha precisa ter pelo menos 8 caracteres.', 'err');
    if ((mode === 'signup' || mode === 'recovery') && pw !== pw2) return authMsg('As senhas não conferem.', 'err');
    btn.disabled = true;
    try {
      if (mode === 'login') { const { error } = await sb.auth.signInWithPassword({ email, password: pw }); if (error) throw error; }
      else if (mode === 'signup') {
        const { data, error } = await sb.auth.signUp({ email, password: pw, options: { emailRedirectTo: back } }); if (error) throw error;
        if (!data.session) authMsg('Conta criada! Enviamos um e-mail de confirmação: abra o link e depois entre aqui.', 'ok');
      } else if (mode === 'forgot') {
        const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo: back }); if (error) throw error;
        authMsg('Se esse e-mail tiver cadastro, enviamos um link para redefinir a senha.', 'ok');
      } else {
        const { data, error } = await sb.auth.updateUser({ password: pw }); if (error) throw error;
        recovering = false; history.replaceState(null, '', location.pathname); toast('Senha atualizada.'); await startSession(data.user);
      }
    } catch (err) { authMsg(tr(err.message), 'err'); } finally { btn.disabled = false; }
  }

  /* ---------- inicialização ---------- */
  async function cloudInit() {
    if (!CFG_SET) return setStatus('local');
    $('#btn-sync').hidden = false; $('#btn-logout').hidden = false;
    if (!CLOUD_ON) { $('#auth').hidden = false; $('#auth-form').hidden = true; $('#auth-fail').hidden = false; return; }
    $('#auth-tabs').addEventListener('click', (e) => e.target.dataset.mode && setMode(e.target.dataset.mode));
    $('#auth-form').addEventListener('submit', submitAuth);
    $('#auth-forgot').onclick = () => setMode('forgot'); $('#auth-back').onclick = () => setMode('login');
    $('#btn-logout').onclick = logout; $('#btn-sync').onclick = async () => { try { await pull(); await flush(); } catch (e) { toast('Falha ao sincronizar: ' + (e.message || e), 'neg'); } };
    addEventListener('online', () => { if (me) { pull().catch(() => {}); flush(); } });
    addEventListener('offline', () => me && setStatus('offline'));
    document.addEventListener('visibilitychange', () => { if (!document.hidden && me) pull().catch(() => {}); });
    addEventListener('beforeunload', (e) => { if (me && (dirty || busy || failN)) { e.preventDefault(); e.returnValue = ''; } });
    authMsg('Verificando sessão…');
    sb.auth.onAuthStateChange((ev, session) => setTimeout(() => {                    // fora do callback, como recomenda o supabase-js
      if (ev === 'PASSWORD_RECOVERY') { recovering = true; $('#auth').hidden = false; setMode('recovery'); }
      else if (session?.user && ev !== 'SIGNED_OUT') startSession(session.user);
      else if (ev === 'SIGNED_OUT' && me) endSession(false);
      else if (ev === 'INITIAL_SESSION' && !session) { $('#auth').hidden = false; setMode('login'); }
    }, 0));
  }

  if (CFG_SET) { $('#auth').hidden = false; if (CLOUD_ON) { sb = supabase.createClient(CFG.SUPABASE_URL, CFG.SUPABASE_ANON_KEY, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } }); KEY = 'caderno_anon_tmp'; state = emptyState(); } }  // nunca mostra/grava dados locais antigos antes do login
  document.addEventListener('DOMContentLoaded', cloudInit);
  Object.assign(globalThis, { cloudChanged, persistLocal, cloudInit, __cloud: { flush, pull, logout, submitAuth, setMode, applyRow, hs, get me() { return me; }, get failN() { return failN; }, get dirty() { return dirty; } } });
})();
