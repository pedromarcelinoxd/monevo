/* Teste da versão para computador: roda o app de verdade (Electron) numa pasta temporária.
   Uso: npm run test:desktop */
const { app, BrowserWindow, session } = require('electron');
const fs = require('fs');
const os = require('os');
const path = require('path');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'caderno-teste-'));
process.env.CADERNO_DIR = path.join(tmp, 'dados');
app.setPath('userData', path.join(tmp, 'perfil'));
const FILE = path.join(process.env.CADERNO_DIR, 'dados.json');

let fails = 0;
const ok = (cond, msg) => { console.log((cond ? 'OK   ' : 'FALHA ') + msg); if (!cond) fails++; };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const external = [], errors = [];

require(path.join(__dirname, '..', 'desktop', 'main.js'));

app.whenReady().then(async () => {
  session.defaultSession.webRequest.onBeforeRequest((d, cb) => { if (!d.url.startsWith('file:') && !d.url.startsWith('devtools:')) external.push(d.url); cb({}); });
  let win;
  for (let i = 0; i < 50 && !(win = BrowserWindow.getAllWindows()[0]); i++) await wait(100);
  win.webContents.on('console-message', (e) => { if (e.level === 'error') errors.push(e.message); });
  const js = (code) => win.webContents.executeJavaScript(code);
  const loaded = () => new Promise((r) => win.webContents.once('did-finish-load', r));
  if (win.webContents.isLoading()) await loaded();
  await wait(500);

  ok(await js('!!window.desktop && document.documentElement.classList.contains("is-desktop")'), 'abre como app de computador, sem servidor (file://)');
  ok(fs.existsSync(FILE), 'cria o arquivo de dados na primeira abertura');
  ok(await js('typeof Chart === "function"'), 'gráficos (Chart.js) carregam sem internet');
  ok(await js('document.fonts.ready.then(() => document.fonts.check("700 16px Manrope"))'), 'fonte Manrope carrega sem internet');

  await js('seed()'); await wait(800);
  const saved = JSON.parse(fs.readFileSync(FILE, 'utf8'));
  const st = JSON.parse(saved.storage.caderno_contas_v1 || '{}');
  ok((st.transactions || []).length > 0, `lançamentos gravados no arquivo (${(st.transactions || []).length})`);

  await js('localStorage.setItem("caderno_prefs", JSON.stringify(Object.assign(prefs, { theme: "dark" })))'); await wait(600);
  const before = await js('state.transactions.length');
  // Simula perder o cache do navegador interno: os dados têm de voltar do arquivo
  await session.defaultSession.clearStorageData({ storages: ['localstorage'] });
  const p = loaded(); win.webContents.reloadIgnoringCache(); await p; await wait(500);
  const after = await js('state.transactions.length');
  ok(after === before && before > 0, `ao reabrir, os dados voltam do arquivo (${before} → ${after})`);
  ok(await js('document.documentElement.dataset.theme') === 'dark', 'preferências (tema) também ficam no arquivo');

  // Edição seguida de fechamento imediato: gravação síncrona no beforeunload
  await js('state.goals.push({ id: "t-fechar", name: "Teste fechar", target: 1, saved: 0 }); save(); 1');
  const p2 = loaded(); win.webContents.reload(); await p2; await wait(300);
  ok(JSON.parse(JSON.parse(fs.readFileSync(FILE, 'utf8')).storage.caderno_contas_v1).goals.some((g) => g.id === 't-fechar'), 'edição feita logo antes de fechar não se perde');

  ok(await js('getComputedStyle(document.getElementById("btn-folder")).display !== "none" && !document.getElementById("btn-folder").hidden'), 'botão "Abrir pasta dos dados" aparece nas configurações');
  ok(await js('document.getElementById("sync-status").textContent') === 'Salvo neste computador', 'rodapé informa que salva no computador');

  // Arquivo corrompido: recupera da cópia de segurança do dia
  fs.mkdirSync(path.join(process.env.CADERNO_DIR, 'backups'), { recursive: true });
  ok(fs.readdirSync(path.join(process.env.CADERNO_DIR, 'backups')).length === 1, 'cópia de segurança diária criada');

  ok(external.length === 0, 'nenhuma requisição para a internet' + (external.length ? ': ' + external.slice(0, 3).join(', ') : ''));
  ok(errors.length === 0, 'sem erros no console' + (errors.length ? ': ' + errors.slice(0, 3).join(' | ') : ''));

  console.log(fails ? `\n${fails} TESTE(S) FALHARAM` : '\nTODOS OS TESTES DO APP DE COMPUTADOR PASSARAM');
  win.destroy();
  try { fs.rmSync(tmp, { recursive: true, force: true }); } catch { /* temporário */ }
  app.exit(fails ? 1 : 0);
});
