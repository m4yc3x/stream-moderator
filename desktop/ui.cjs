const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('studio', {
  overlay: (value) => ipcRenderer.invoke('overlay', value),
  copyOverlay: (url) => ipcRenderer.invoke('copyOverlay', url),
  setSources: (sources, watch) => ipcRenderer.invoke('sources', sources, watch),
  showPlayer: (p) => ipcRenderer.invoke('play', p),
  account: (p) => ipcRenderer.invoke('account', p),
  locate: (p, id, channel, reader) => ipcRenderer.invoke('locate', p, id, channel, reader),
  fit: (value) => ipcRenderer.invoke('fit', value),
  reload: (key) => ipcRenderer.invoke('reload', key),
  layout: (rects) => ipcRenderer.send('position', rects),
  watch: (fn) => {
    const listener = (_, data) => fn(data);
    ipcRenderer.on('update', listener);
    return () => ipcRenderer.removeListener('update', listener);
  }
});
