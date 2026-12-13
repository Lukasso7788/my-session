const { isMySessionUrl } = require("./oauth-protocol.cjs");

function registerFocusShieldBridge(ipcMain, web) {
    ipcMain.handle("mysession:focusshield", async (event, input, token) => {
        if (event.sender !== web || event.senderFrame !== web.mainFrame ||
            !isMySessionUrl(event.senderFrame?.url)) return { ok: false, error: "untrusted_page" };
        if (typeof token !== "string" || !/^[\w-]+\.[\w-]+\.[\w-]+$/.test(token) || token.length > 8192) {
            return { ok: false, error: "sign_in_required" };
        }
        const action = input?.action;
        if (!["status", "start", "stop", "block", "save-list", "running-apps", "installed-apps", "open"].includes(action)) {
            return { ok: false, error: "invalid_action" };
        }
        const body = { action, task: String(input?.task || "").slice(0, 240), listId: String(input?.listId || "").slice(0, 128),
            minutes: Number.isInteger(input?.minutes) && input.minutes >= 1 && input.minutes <= 1440 ? input.minutes : 25,
            name: typeof input?.name === "string" ? input.name.slice(0, 64) : "",
            schedule: input?.schedule && {
                enabled: true,
                locked: input.locked === true,
                days: Array.isArray(input.schedule.days) ? input.schedule.days.slice(0, 7) : [],
                start: String(input.schedule.start || "").slice(0, 5),
                end: String(input.schedule.end || "").slice(0, 5),
                timeZone: String(input.schedule.timeZone || "").slice(0, 100),
            },
            locked: input?.locked === true,
            custom: Array.isArray(input?.custom) ? input.custom.slice(0, 100).filter((item) => typeof item === "string" && item.length <= 1024) : [],
            items: Array.isArray(input?.items) ? input.items.slice(0, 300).filter((item) => typeof item === "string" && item.length <= 1024) : [],
        };
        try {
            const response = await fetch("http://127.0.0.1:43117/v1/mysession-room", {
                method: "POST",
                headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
                body: JSON.stringify(body),
                redirect: "error",
                signal: AbortSignal.timeout(30000),
            });
            if (response.status === 404) return { ok: false, error: "companion_update_required" };
            return await response.json();
        } catch {
            return { ok: false, error: "companion_unavailable" };
        }
    });
    web.once("destroyed", () => ipcMain.removeHandler("mysession:focusshield"));
}

module.exports = { registerFocusShieldBridge };
