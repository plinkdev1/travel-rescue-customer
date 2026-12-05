const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("sandbox", {
  apps: () => ipcRenderer.invoke("apps"),
  brand: () => ipcRenderer.invoke("brand"),
  open: (id) => ipcRenderer.send("open", id),
  reset: () => ipcRenderer.invoke("reset"),
  status: () => ipcRenderer.invoke("status"),
  onBackend: (fn) => ipcRenderer.on("backend", (_e, d) => fn(d)),
});
