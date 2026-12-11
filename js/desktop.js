/* =====================================================================
   Versão para computador: guarda os dados num arquivo do PC.
   Carregado antes de todos os outros scripts. No navegador comum não faz nada.

   O app continua lendo e gravando no localStorage, como sempre. Aqui:
   1. ao abrir, o conteúdo do arquivo (Documentos\Monevo\dados.json)
      é colocado no localStorage, antes de o app ler os dados;
   2. a cada gravação, as chaves do app ("caderno_…") são enviadas para o arquivo
      (agrupadas em ~300 ms, e na hora ao fechar a janela).
   ===================================================================== */
(() => {
  if (!window.desktop) return;
  const PREFIX = 'caderno_';
  const own = (k) => typeof k === 'string' && k.startsWith(PREFIX);
  const ls = window.localStorage;

  const r = window.desktop.ler();
  // Arquivo ilegível e sem cópia de segurança: não grava nada por cima dele
  const readOnly = !!r.error;
  if (r.data && typeof r.data === 'object') {
    Object.keys(ls).filter(own).forEach((k) => ls.removeItem(k));
    Object.entries(r.data).forEach(([k, v]) => { if (own(k) && typeof v === 'string') ls.setItem(k, v); });
  }

  const snapshot = () => { const o = {}; Object.keys(ls).filter(own).forEach((k) => { o[k] = ls.getItem(k); }); return o; };
  let timer = 0, failed = false;
  const flush = async () => {
    timer = 0;
    const res = await window.desktop.salvar(snapshot());
    if (res !== true && !failed) {
      failed = true;
      if (typeof toast === 'function') toast('Não foi possível salvar no arquivo de dados: ' + res);
    } else if (res === true) failed = false;
  };
  const schedule = (k) => { if (readOnly || !own(k)) return; clearTimeout(timer); timer = setTimeout(flush, 300); };

  const P = Storage.prototype, set = P.setItem, rem = P.removeItem, clr = P.clear;
  P.setItem = function (k, v) { set.call(this, k, v); if (this === ls) schedule(k); };
  P.removeItem = function (k) { rem.call(this, k); if (this === ls) schedule(k); };
  P.clear = function () { clr.call(this); if (this === ls) schedule(PREFIX); };

  window.addEventListener('beforeunload', () => { if (timer && !readOnly) { clearTimeout(timer); window.desktop.salvarAgora(snapshot()); } });
  // Primeira abertura: cria o arquivo já com o que houver
  if (!r.data && !readOnly) schedule(PREFIX);

  window.addEventListener('DOMContentLoaded', () => {
    document.documentElement.classList.add('is-desktop');
    const hint = document.getElementById('data-hint');
    if (hint) hint.textContent = `Tudo fica salvo neste computador, em ${r.file}. Uma cópia de segurança é feita por dia na pasta "backups".`;
    const btn = document.getElementById('btn-folder');
    if (btn) { btn.hidden = false; btn.onclick = () => window.desktop.abrirPasta(); }
  });
  window.addEventListener('load', () => {
    const st = document.getElementById('sync-status');
    if (st) st.textContent = readOnly ? 'Arquivo de dados com erro · nada está sendo salvo' : 'Salvo neste computador';
  });
})();
