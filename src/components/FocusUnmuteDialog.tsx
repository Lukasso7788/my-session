import { useEffect, useRef, useState } from "react";
import { Icon } from "../pages/livekit/LiveKitUI";
import "./FocusUnmuteDialog.css";

type Props = { light: boolean; busy?: boolean; onCancel: () => void; onConfirm: () => void };
export default function FocusUnmuteDialog({ light, busy = false, onCancel, onConfirm }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const [closing, setClosing] = useState(false);
  const [visible, setVisible] = useState(false);
  const closeAction = useRef<"cancel" | "confirm" | null>(null);
  const callbacks = useRef({ onCancel, onConfirm });
  callbacks.current = { onCancel, onConfirm };
  const requestClose = (action: "cancel" | "confirm") => {
    if (busy || closeAction.current) return;
    closeAction.current = action;
    setVisible(false);
    setClosing(true);
  };
  useEffect(() => {
    if (!closing) return;
    const view = ref.current?.ownerDocument.defaultView;
    if (!view) return;
    const finish = () => {
      if (closeAction.current === "confirm") callbacks.current.onConfirm();
      else callbacks.current.onCancel();
    };
    if (view.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      finish();
      return;
    }
    // Leave a frame beyond the CSS transition before unmounting the native dialog.
    const timer = view.setTimeout(finish, 280);
    return () => view.clearTimeout(timer);
  }, [closing]);
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    const previous = dialog.ownerDocument.activeElement as HTMLElement | null;
    const view = dialog.ownerDocument.defaultView;
    dialog.showModal();
    // showModal changes display/top-layer membership. Paint the transparent
    // starting state first; a transition in the same frame can be skipped.
    let secondFrame = 0;
    const firstFrame = view?.requestAnimationFrame(() => {
      secondFrame = view.requestAnimationFrame(() => {
        if (!closeAction.current) setVisible(true);
      });
    });
    return () => {
      if (firstFrame !== undefined) view?.cancelAnimationFrame(firstFrame);
      view?.cancelAnimationFrame(secondFrame);
      if (dialog.open) dialog.close();
      previous?.focus();
    };
  }, []);
  return <dialog ref={ref} className="ms-focus-unmute" data-light={light} data-visible={visible} data-closing={closing} aria-labelledby="focus-unmute-title" aria-describedby="focus-unmute-description" onCancel={event => { event.preventDefault(); requestClose("cancel"); }}>
    <div className="ms-focus-unmute-heading">
      <span className="ms-focus-unmute-icon"><Icon name="mic-off" theme={light ? "light" : "dark"} className="h-5 w-5" /></span>
      <h2 id="focus-unmute-title">It's time for quiet focus</h2>
    </div>
    <p id="focus-unmute-description">People are focusing. Consider using the chat instead. Are you sure you want to unmute?</p>
    <div className="ms-focus-unmute-actions">
      <button type="button" autoFocus disabled={busy || closing} onClick={() => requestClose("cancel")}>Stay muted</button>
      <button type="button" disabled={busy || closing} onClick={() => requestClose("confirm")}>{busy ? "Unmuting..." : "Unmute anyway"}</button>
    </div>
  </dialog>;
}
