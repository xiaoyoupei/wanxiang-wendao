const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('wendao', {
  platform: process.platform,
  detectPython: () => ipcRenderer.invoke('python:detect'),
  diagnosePython: (payload) => ipcRenderer.invoke('python:diagnose', payload),
  selectPython: () => ipcRenderer.invoke('python:select'),
  startPythonLanguageServer: (payload) => ipcRenderer.invoke('python-lsp:start', payload),
  sendPythonLanguageMessage: (message) => ipcRenderer.invoke('python-lsp:send', { message }),
  stopPythonLanguageServer: () => ipcRenderer.invoke('python-lsp:stop'),
  onPythonLanguageMessage: (callback) => {
    const handler = (_event, message) => callback(message)
    ipcRenderer.on('python-lsp:message', handler)
    return () => ipcRenderer.removeListener('python-lsp:message', handler)
  },
  onPythonLanguageStatus: (callback) => {
    const handler = (_event, status) => callback(status)
    ipcRenderer.on('python-lsp:status', handler)
    return () => ipcRenderer.removeListener('python-lsp:status', handler)
  },
  runPython: (payload) => ipcRenderer.invoke('python:run', payload),
  listProjects: () => ipcRenderer.invoke('projects:list'),
  readProjectFile: (payload) => ipcRenderer.invoke('projects:read', payload),
  writeProjectFile: (payload) => ipcRenderer.invoke('projects:write', payload),
  checkpointProject: (payload) => ipcRenderer.invoke('projects:checkpoint', payload),
  listProjectCheckpoints: (payload) => ipcRenderer.invoke('projects:checkpoints', payload),
  runProject: (payload) => ipcRenderer.invoke('projects:run', payload),
  testProject: (payload) => ipcRenderer.invoke('projects:test', payload),
  getDefaultServerUrl: () => ipcRenderer.invoke('server:default-url'),
  startSect: (profile) => ipcRenderer.invoke('sect:start', profile),
  stopSect: () => ipcRenderer.invoke('sect:stop'),
  getSectStatus: () => ipcRenderer.invoke('sect:status'),
  getLeaderboard: (baseUrl) => ipcRenderer.invoke('sect:leaderboard', baseUrl),
  submitScore: (baseUrl, record) => ipcRenderer.invoke('sect:submit', baseUrl, record),
})
