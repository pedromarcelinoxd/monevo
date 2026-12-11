'use strict';
/* Ponte mínima e segura entre a página e o processo principal (só estas funções ficam expostas). */
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('desktop', {
  ler: () => ipcRenderer.sendSync('dados:ler'),
  salvar: (storage) => ipcRenderer.invoke('dados:salvar', storage),
  salvarAgora: (storage) => ipcRenderer.sendSync('dados:salvar-agora', storage),
  abrirPasta: () => ipcRenderer.invoke('dados:abrir-pasta'),
});
