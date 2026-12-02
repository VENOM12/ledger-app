const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('licenseAPI', {
  getStatus: () => ipcRenderer.invoke('license:getStatus'),
  activate: (licenseKey) => ipcRenderer.invoke('license:activate', { licenseKey }),
  revalidate: () => ipcRenderer.invoke('license:revalidate')
});

contextBridge.exposeInMainWorld('shellAPI', {
  openExternal: (url) => ipcRenderer.invoke('shell:openExternal', url)
});

contextBridge.exposeInMainWorld('taxRecordsAPI', {
  saveManualEntry: (opts) => ipcRenderer.invoke('taxRecords:saveManualEntry', opts),
  deleteManualEntry: (filePath) => ipcRenderer.invoke('taxRecords:deleteManualEntry', filePath),
  openFolder: () => ipcRenderer.invoke('taxRecords:openFolder')
});

contextBridge.exposeInMainWorld('marketAPI', {
  getConfig: () => ipcRenderer.invoke('market:getConfig'),
  saveConfig: (cfg) => ipcRenderer.invoke('market:saveConfig', cfg),
  clearConfig: () => ipcRenderer.invoke('market:clearConfig'),
  lookup: (query) => ipcRenderer.invoke('market:lookup', { query }),
  sellerStatus: () => ipcRenderer.invoke('ebaySeller:status'),
  sellerSaveRuName: (ruName) => ipcRenderer.invoke('ebaySeller:saveRuName', { ruName }),
  sellerConnect: () => ipcRenderer.invoke('ebaySeller:connect'),
  sellerDisconnect: () => ipcRenderer.invoke('ebaySeller:disconnect'),
  sellerOrders: (since) => ipcRenderer.invoke('ebaySeller:orders', { since })
});

contextBridge.exposeInMainWorld('emailAPI', {
  getAccounts: () => ipcRenderer.invoke('email:getAccounts'),
  addAccount: (config) => ipcRenderer.invoke('email:addAccount', config),
  updateAccountCatchAll: (id, catchAllDomains) => ipcRenderer.invoke('email:updateAccountCatchAll', { id, catchAllDomains }),
  removeAccount: (id) => ipcRenderer.invoke('email:removeAccount', { id }),
  resetTracking: (id, days) => ipcRenderer.invoke('email:resetTracking', { id, days }),
  forgetMessages: (ids, sinceISO) => ipcRenderer.invoke('email:forgetMessages', { ids, sinceISO }),
  sync: (opts) => ipcRenderer.invoke('email:sync', opts)
});

contextBridge.exposeInMainWorld('invoiceAPI', {
  exportPdf: (html, suggestedName) => ipcRenderer.invoke('invoice:exportPdf', { html, suggestedName }),
  sendEmail: (opts) => ipcRenderer.invoke('invoice:sendEmail', opts)
});

contextBridge.exposeInMainWorld('updaterAPI', {
  check: () => ipcRenderer.invoke('updater:check'),
  download: () => ipcRenderer.invoke('updater:download'),
  install: () => ipcRenderer.invoke('updater:install'),
  getVersion: () => ipcRenderer.invoke('app:getVersion'),
  onStatus: (callback) => ipcRenderer.on('updater:status', (evt, payload) => callback(payload))
});
