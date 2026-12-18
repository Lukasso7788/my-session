import { useState } from "react";

const STORAGE_KEY = "mysession_room_snowfall";

export function useRoomSnowfall() {
    const [enabled, setEnabled] = useState(() => {
        try {
            return window.localStorage.getItem(STORAGE_KEY) !== "off";
        } catch {
            return true;
        }
    });

    function changeEnabled(next: boolean) {
        setEnabled(next);
        try {
            window.localStorage.setItem(STORAGE_KEY, next ? "on" : "off");
        } catch {
            // The setting still applies to the open room when storage is unavailable.
        }
    }

    return [enabled, changeEnabled] as const;
}
