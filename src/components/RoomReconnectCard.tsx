import type { ReactNode } from "react";
import "./room-joining-indicator.css";
import "./RoomReconnectCard.css";

export default function RoomReconnectCard({ light, title, children }: { light: boolean; title: string; children: ReactNode }) {
  return <section className="ms-reconnect-card" data-light={light} aria-label="Connection recovery">
    <div className="ms-reconnect-heading" role="status">
      <span className="ms-reconnect-symbol" aria-hidden="true"><span /></span>
      <span className="ms-room-joining-word">{title}</span>
    </div>
    {children}
  </section>;
}
