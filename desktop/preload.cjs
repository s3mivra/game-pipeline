// Sandboxed preload: the renderer gets exactly two capabilities, both validated in main.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('semivra', Object.freeze({
  getToken: () => ipcRenderer.invoke('auth:token'),
  openProjectDir: (projectId) => ipcRenderer.invoke('project:open', String(projectId)),
}));
