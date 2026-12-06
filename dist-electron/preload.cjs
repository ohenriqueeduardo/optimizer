"use strict";

// electron/preload.ts
var import_electron = require("electron");
import_electron.contextBridge.exposeInMainWorld("mwApi", {
  getSystemInfo: () => import_electron.ipcRenderer.invoke("mw:get-system-info"),
  getLiveMetrics: () => import_electron.ipcRenderer.invoke("mw:get-live-metrics"),
  checkWindowsUpdate: () => import_electron.ipcRenderer.invoke("mw:check-windows-update"),
  scanDrivers: () => import_electron.ipcRenderer.invoke("mw:scan-drivers"),
  openSystemUri: (uri) => import_electron.ipcRenderer.invoke("mw:open-uri", uri),
  runOptimizationTasks: (jobId, tasks, simulateOnly) => import_electron.ipcRenderer.invoke("mw:run-optimization-tasks", { jobId, tasks, simulateOnly }),
  scanUpgradableApps: () => import_electron.ipcRenderer.invoke("mw:scan-upgradable-apps"),
  upgradeAllApps: (jobId, options) => import_electron.ipcRenderer.invoke("mw:upgrade-apps", { jobId, options }),
  installSelectedApps: (jobId, apps) => import_electron.ipcRenderer.invoke("mw:install-apps", { jobId, apps }),
  relaunchAsAdmin: () => import_electron.ipcRenderer.invoke("mw:relaunch-admin"),
  onTaskProgress: (callback) => {
    const listener = (_event, data) => callback(data);
    import_electron.ipcRenderer.on("mw:task-progress", listener);
    return () => import_electron.ipcRenderer.removeListener("mw:task-progress", listener);
  }
});
//# sourceMappingURL=preload.cjs.map
