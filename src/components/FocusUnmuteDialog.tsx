import { useEffect, useRef } from "react";
import { Icon } from "../pages/livekit/LiveKitUI";
import "./FocusUnmuteDialog.css";

type Props = { light: boolean; busy?: boolean; onCancel: () => void; onConfirm: () => void };
export default function FocusUnmuteDialog({ light, busy = false, onCancel, onConfirm }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    const previous = dialog.ownerDocument.activeElement as HTMLElement | null;
    dialog.showModal();
    return () => { if (dialog.open) dialog.close(); previous?.focus(); };
  }, []);
  return <dialog ref={ref} className="ms-focus-unmute" data-light={light} aria-labelledby="focus-unmute-title" aria-describedby="focus-unmute-description" onCancel={event => { event.preventDefault(); if (!busy) onCancel(); }}>
    <div className="ms-focus-unmute-heading">
      <span className="ms-focus-unmute-icon"><Icon name="mic-off" theme={light ? "light" : "dark"} className="h-5 w-5" /></span>
      <h2 id="focus-unmute-title">It's time for quiet focus</h2>
    </div>
    <p id="focus-unmute-description">People are focusing. Consider using the chat instead. Are you sure you want to unmute?</p>
    <div className="ms-focus-unmute-actions">
      <button type="button" autoFocus disabled={busy} onClick={onCancel}>Stay muted</button>
      <button type="button" disabled={busy} onClick={onConfirm}>{busy ? "Unmuting..." : "Unmute anyway"}</button>
    </div>
  </dialog>;
}
