const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("mySessionFocusShield", {
    command: (input, token) => ipcRenderer.invoke("mysession:focusshield", input, token),
});
