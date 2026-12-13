import React, { useId, useRef, useState } from "react";
import CreateRoomHosting from "./CreateRoomHosting";
import "./scheduleHostingDialog.css";
import SessionCard from "./SessionCard";

const previewRooms = [
  { id: "preview-deep-work", title: "50/10 Deep Work – 24/7", avatarUrl: "/images/landing/hero-card-avatar-alex.png" },
  { id: "preview-pomodoro", title: "25/5 Pomodoro – 24/7", avatarUrl: "/images/landing/hero-card-avatar-sofia.png" },
];

const sessions = [
  { hour: 10, title: "Morning Deep Work", duration: 120 },
  { hour: 15, title: "25/5 Pomodoro", duration: 60 },
];

export function ScheduleOpenTimes({ ranges, onCreate, canHost, onSaved, initialStart, sampleDay }: { ranges?: string[]; onCreate?: () => void; canHost?: () => boolean; onSaved?: () => void; initialStart?: string; sampleDay?: number }) {
  const preview = ranges === undefined || sampleDay !== undefined;
  const titleId = useId();
  const date = new Date();
  date.setDate(date.getDate() + (sampleDay ?? 1));
  const [hostingMounted, setHostingMounted] = useState(false);
  const hostingDialog = useRef<HTMLDialogElement>(null);
  const [showTimes, setShowTimes] = useState(false);
  return (
    <div className="mb-8 space-y-3">
      {sampleDay !== undefined && <h3 className="inline-flex rounded-full border border-[#DBD8D8] bg-[#F8F8F8] px-4 py-2 text-sm font-semibold">
        {date.toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" })}
      </h3>}
      {preview && <div className="session-card-stack">
        {(sampleDay === 2 ? [{ hour: 8, title: "All-day hosted focus · 24/7", duration: 840 }] : sessions).map(({ hour, title, duration }) => {
          const start = new Date(date);
          start.setHours(hour, 0, 0, 0);
          return (
            <div className="session-card-stack-item" key={hour}>
              <SessionCard inSchedule session={{
                id: "schedule-preview-" + (sampleDay ?? 1) + "-" + hour,
                title,
                host_id: "preview-host",
                host_profile: { full_name: "Alex" },
                session_format_type: "group",
                session_bookings: [],
                duration_minutes: duration,
                max_participants: 12,
                start_time: start.toISOString(),
              }} />
            </div>
          );
        })}
      </div>}
      {ranges?.length !== 0 && <div className="flex flex-col items-center gap-3 px-4 py-5 text-center font-inter">
        <div className="min-w-0 space-y-2">
          <div className="flex flex-wrap items-center justify-center gap-2">
            <h4 className="mr-1 text-sm font-semibold text-[#2F2F2F]">Open times</h4>
            {(ranges ?? ["12:00–15:00", "16:00–18:00"]).map((range) => (
              <span key={range} className="rounded-full border border-[#E4E1E1] bg-[#F8F8F8] px-2.5 py-1 text-xs font-medium tabular-nums text-[#454545]">{range}</span>
            ))}
          </div>
          <p className="text-sm text-[#606060]">Schedule a session or host in a 24/7 room during an open time.</p>
        </div>
        <div className="flex flex-wrap justify-center gap-2">
          <button type="button" aria-haspopup="dialog" onClick={() => {
            if (canHost && !canHost()) return;
            setHostingMounted(true);
            hostingDialog.current?.showModal();
          }}
            className="inline-flex items-center gap-2 rounded-full border border-[#2F2F2F] bg-[#2F2F2F] px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[#454545]">
            <span aria-hidden="true" className="h-5 w-5 shrink-0 bg-current [mask:url(/icons/host-a-time.svg)_center/contain_no-repeat]" />
            Host a time
          </button>
          <button type="button" aria-expanded={showTimes} onClick={onCreate ?? (() => setShowTimes(!showTimes))}
            className="group inline-flex items-center gap-2 rounded-full border border-[#2F2F2F] px-5 py-2.5 text-sm font-medium transition-colors hover:bg-[#2F2F2F] hover:text-white">
            <img src="/icons/create-session.svg" className="h-5 w-5 group-hover:invert" alt="" />
            Create session
          </button>
        </div>
        {showTimes && <label className="w-full text-sm">Preferred start <select className="ml-2 rounded-lg border px-2 py-1">
          <option>12:00</option><option>13:00</option><option>14:00</option><option>16:00</option><option>17:00</option>
        </select></label>}
      </div>}
      <dialog ref={hostingDialog} aria-labelledby={titleId}
        className="schedule-hosting-dialog fixed inset-auto left-1/2 top-1/2 !m-0 -translate-x-1/2 -translate-y-1/2 max-h-[90dvh] w-[min(42rem,calc(100%_-_2rem))] overflow-y-auto rounded-2xl bg-white text-[#2F2F2F] backdrop:bg-black/45">
        <header className="flex items-center justify-between border-b border-[#E6E6E6] px-5 py-3">
          <h2 id={titleId} className="font-semibold">Host a time</h2>
          <form method="dialog"><button aria-label="Close" className="grid h-8 w-8 place-items-center rounded-full hover:bg-[#F3F3F3]">×</button></form>
        </header>
        {hostingMounted && <CreateRoomHosting initialStartLocal={initialStart} preview={preview} previewRooms={preview ? previewRooms : undefined} onSaved={() => {
          hostingDialog.current?.close();
          onSaved?.();
        }} />}
      </dialog>
    </div>
  );
}
