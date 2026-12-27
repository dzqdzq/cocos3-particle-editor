const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('editorAPI', {
  openPlist: () => ipcRenderer.invoke('dialog:openPlist'),
  savePlist: (payload) => ipcRenderer.invoke('dialog:savePlist', payload),
  openTexture: () => ipcRenderer.invoke('dialog:openTexture'),
  savePng: (payload) => ipcRenderer.invoke('dialog:savePng', payload),
  openBackground: () => ipcRenderer.invoke('dialog:openBackground'),
  onMenu: (channel, handler) => {
    const valid = ['menu:open', 'menu:save', 'menu:saveAs', 'menu:exportPng'];
    if (!valid.includes(channel)) return;
    ipcRenderer.on(channel, () => handler());
  },
});
