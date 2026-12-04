const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('editorAPI', {
  listTiles:    () => ipcRenderer.invoke('editor-list-tiles'),
  readTile:     (name) => ipcRenderer.invoke('editor-read-tile', name),
  tileExists:   (name) => ipcRenderer.invoke('editor-tile-exists', name),
  saveTile:     (name, dataURL) => ipcRenderer.invoke('editor-save-tile', name, dataURL),
  loadRulesets: () => ipcRenderer.invoke('load-rulesets'),
  saveRulesets: (data) => ipcRenderer.invoke('save-rulesets', data),
  loadPainterMaps: () => ipcRenderer.invoke('load-painter-maps'),
  savePainterMaps: (data) => ipcRenderer.invoke('save-painter-maps', data),
  loadSceneryCases: () => ipcRenderer.invoke('load-scenery-cases'),
  saveSceneryCases: (data) => ipcRenderer.invoke('save-scenery-cases', data),
  loadSceneryPictures: () => ipcRenderer.invoke('load-scenery-pictures'),
  saveSceneryPictures: (data) => ipcRenderer.invoke('save-scenery-pictures', data),
  loadStructures: () => ipcRenderer.invoke('load-structures'),
  saveStructures: (data) => ipcRenderer.invoke('save-structures', data),
})
