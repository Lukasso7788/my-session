import { useState } from "react";
import { ChevronUp } from "lucide-react";

export function ScreenShareOptions({ value, onChange, winter, light, locked }: {
  value: number; onChange: (value: number) => void; winter: boolean; light: boolean; locked: boolean;
}) {
  const [open, setOpen] = useState(false);
  const ink = winter ? "#dcefff" : light ? "#253342" : "#fff";
  return <div style={{ position: "absolute", right: 0, top: 0, width: 22, height: "100%", color: ink }}>
    <button type="button" aria-label="Screen sharing settings" aria-expanded={open}
      onClick={() => setOpen(v => !v)} style={{ position: "absolute", top: "50%", right: 0, width: 22, height: 34, transform: "translateY(-50%)", display: "grid", placeItems: "center" }}>
      <ChevronUp size={10} strokeWidth={2.4} />
    </button>
    {open && <div style={{ position: "absolute", bottom: "100%", marginBottom: 12, left: "50%", transform: "translateX(-50%)", width: 260, padding: 16, borderRadius: 16, background: winter ? "#233e55" : light ? "#eef0f2" : "#292929", color: ink, border: "1px solid " + (winter ? "#52708a" : "#777"), zIndex: 100 }}>
      <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 12 }}>
        <strong>Screen sharing</strong><button type="button" aria-label="Close screen sharing settings" onClick={() => setOpen(false)}>×</button>
      </div>
      <label style={{ display: "block", fontSize: 13 }}>
        Blur strength <output style={{ float: "right" }}>{value ? value + " px" : "Off"}</output>
        <input className={winter ? "ms-winter-blur-slider" : undefined} type="range" disabled={locked} aria-label="Blur strength" min={0} max={8} step={0.25} value={value}
          onChange={e => onChange(Number(e.target.value))}
          style={{ "--blur-progress": `${value / 8 * 100}%`, width: "100%", accentColor: winter ? "#b9dff6" : "#5286f6", marginTop: 12 } as import("react").CSSProperties} />
      </label>
      <p style={{ fontSize: 12, opacity: 0.8, marginTop: 8 }}>{locked ? "Stop sharing to enable blur for your next screen share." : "Blur is shared with everyone. Some details may still be readable."}</p>
    </div>}
  </div>;
}
