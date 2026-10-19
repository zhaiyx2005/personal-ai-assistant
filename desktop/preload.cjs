const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld(
  'assistant',
  Object.freeze({
    invoke: (action, payload = {}) => ipcRenderer.invoke('assistant:action', action, payload),
    onChange: (callback) => {
      const handler = (_, message) => callback(message);
      ipcRenderer.on('assistant:changed', handler);
      return () => ipcRenderer.removeListener('assistant:changed', handler);
    },
  }),
);
