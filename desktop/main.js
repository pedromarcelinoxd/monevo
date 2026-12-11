'use strict';
/* =====================================================================
   Monevo – versão para computador (Electron)
   • Abre o index.html direto do disco: nenhum servidor precisa ficar ligado.
   • Os dados ficam em Documentos\Monevo\dados.json (fácil de achar e copiar).
   • Cada gravação é atômica (arquivo temporário + troca) e há uma cópia de segurança
     por dia na subpasta "backups" (as 30 mais recentes).
   ===================================================================== */
const { app, BrowserWindow, ipcMain, shell, Menu, nativeTheme, dialog } = require('electron');
const fs = require('fs');
const path = require('path');

// CADERNO_DIR permite apontar outra pasta (usado nos testes)
const DIR = process.env.CADERNO_DIR || path.join(app.getPath('documents'), 'Monevo');
// O app se chamava "Caderno de Contas": se a pasta antiga existir e a nova não, ela é renomeada
const OLD_DIR = path.join(app.getPath('documents'), 'Caderno de Contas');
if (!process.env.CADERNO_DIR && !fs.existsSync(DIR) && fs.existsSync(path.join(OLD_DIR, 'dados.json'))) {
  try { fs.renameSync(OLD_DIR, DIR); } catch { try { fs.cpSync(OLD_DIR, DIR, { recursive: true }); } catch (err) { console.error('Falha ao mover a pasta antiga', err); } }
}
const FILE = path.join(DIR, 'dados.json');
const BACKUPS = path.join(DIR, 'backups');
const WIN_STATE = path.join(app.getPath('userData'), 'janela.json');
const KEEP_BACKUPS = 30;

/* ---------- Arquivo de dados ---------- */
const readJson = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));
function latestBackup() {
  try { return fs.readdirSync(BACKUPS).filter((f) => f.endsWith('.json')).sort().pop(); } catch { return null; }
}
/** Lê os dados salvos. Se o arquivo estiver corrompido, recupera a cópia de segurança mais recente. */
function readData() {
  if (!fs.existsSync(FILE)) return { data: null };
  try { return { data: readJson(FILE).storage || null }; } catch (err) {
    const b = latestBackup();
    if (b) {
      try {
        const data = readJson(path.join(BACKUPS, b)).storage || null;
        fs.copyFileSync(FILE, path.join(DIR, `dados-corrompido-${Date.now()}.json`));
        return { data, recovered: b };
      } catch { /* cai para o erro abaixo */ }
    }
    return { data: null, error: String(err.message || err) };
  }
}
/** Antes da primeira gravação de cada dia, guarda o arquivo atual em backups/. */
function dailyBackup() {
  if (!fs.existsSync(FILE)) return;
  const day = new Date().toISOString().slice(0, 10), dest = path.join(BACKUPS, `dados-${day}.json`);
  if (fs.existsSync(dest)) return;
  fs.mkdirSync(BACKUPS, { recursive: true });
  fs.copyFileSync(FILE, dest);
  const all = fs.readdirSync(BACKUPS).filter((f) => /^dados-\d{4}-\d{2}-\d{2}\.json$/.test(f)).sort();
  all.slice(0, Math.max(all.length - KEEP_BACKUPS, 0)).forEach((f) => fs.rmSync(path.join(BACKUPS, f), { force: true }));
}
let lastWritten = '';
function writeData(storage) {
  const body = JSON.stringify({ app: 'caderno-de-contas', version: 1, savedAt: new Date().toISOString(), storage }, null, 1);
  if (body.slice(body.indexOf('"storage"')) === lastWritten) return true;          // nada mudou
  fs.mkdirSync(DIR, { recursive: true });
  dailyBackup();
  const tmp = FILE + '.tmp';
  fs.writeFileSync(tmp, body, 'utf8');
  fs.renameSync(tmp, FILE);
  lastWritten = body.slice(body.indexOf('"storage"'));
  return true;
}
const safeWrite = (storage) => { try { return writeData(storage); } catch (err) { console.error('Falha ao salvar', err); return String(err.message || err); } };

ipcMain.on('dados:ler', (e) => { e.returnValue = { ...readData(), file: FILE, dir: DIR }; });
ipcMain.handle('dados:salvar', (_e, storage) => safeWrite(storage));
ipcMain.on('dados:salvar-agora', (e, storage) => { e.returnValue = safeWrite(storage); });
ipcMain.handle('dados:abrir-pasta', () => { fs.mkdirSync(DIR, { recursive: true }); return shell.openPath(DIR); });

/* ---------- Janela ---------- */
function loadWinState() { try { return readJson(WIN_STATE); } catch { return { width: 1320, height: 860 }; } }
function saveWinState(win) {
  try { fs.writeFileSync(WIN_STATE, JSON.stringify({ ...win.getNormalBounds(), maximized: win.isMaximized() })); } catch { /* sem importância */ }
}
function createWindow() {
  const st = loadWinState();
  const win = new BrowserWindow({
    x: st.x, y: st.y, width: st.width || 1320, height: st.height || 860, minWidth: 380, minHeight: 520,
    title: 'Monevo', icon: path.join(__dirname, 'build', 'icon.png'), show: false,
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#0e0e11' : '#f7f7f8', autoHideMenuBar: true,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: false },
  });
  if (st.maximized) win.maximize();
  win.once('ready-to-show', () => win.show());
  win.on('close', () => saveWinState(win));
  // Links externos abrem no navegador; o app nunca navega para fora dos próprios arquivos
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:/.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (e, url) => { if (!url.startsWith('file:')) { e.preventDefault(); if (/^https?:/.test(url)) shell.openExternal(url); } });
  win.loadFile(path.join(__dirname, '..', 'index.html'));
  return win;
}

// Uma janela só: abrir o atalho de novo traz a janela que já está aberta
if (!app.requestSingleInstanceLock()) app.quit();
else {
  let main = null;
  app.on('second-instance', () => { if (main) { if (main.isMinimized()) main.restore(); main.focus(); } });
  app.whenReady().then(() => {
    Menu.setApplicationMenu(null);
    const r = readData();
    main = createWindow();
    if (r.recovered) dialog.showMessageBox(main, { type: 'warning', title: 'Monevo', message: 'O arquivo de dados estava danificado.', detail: `Os dados foram recuperados da cópia de segurança ${r.recovered}. O arquivo danificado foi guardado na mesma pasta.` });
    else if (r.error) dialog.showMessageBox(main, { type: 'error', title: 'Monevo', message: 'Não foi possível ler o arquivo de dados.', detail: `${FILE}\n\n${r.error}\n\nNada será gravado por cima dele até você resolver: abra a pasta pelo menu Configurações e dados.` });
  });
  app.on('window-all-closed', () => app.quit());
}
