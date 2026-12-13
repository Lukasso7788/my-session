import { useEffect, useState } from "react";
import { supabase } from "../lib/supabase";
import { HOST_GUIDE_PATH } from "../lib/hostGuideLinks";
import { HOST_DEFAULT_DURATION_MINUTES, hostWindowFromDraft, toYmd } from "../lib/hostTimePicker";
import HostTimePicker from "./HostTimePicker";

type Room = { id: string; title: string };

export default function CreateRoomHosting({ preview, previewRooms, initialStartLocal, onSaved }: { preview: boolean; previewRooms?: Room[]; initialStartLocal?: string; onSaved: () => void }) {
  const [rooms, setRooms] = useState<Room[] | null>(preview ? previewRooms ?? null : null);
  const [room, setRoom] = useState("");
  const [initialStart] = useState(() => initialStartLocal ? new Date(initialStartLocal) : new Date(Math.ceil((Date.now() + 60_000) / 900_000) * 900_000));
  const [day, setDay] = useState(() => toYmd(initialStart));
  const [start, setStart] = useState(() => `${String(initialStart.getHours()).padStart(2, "0")}:${String(initialStart.getMinutes()).padStart(2, "0")}`);
  const [duration, setDuration] = useState(HOST_DEFAULT_DURATION_MINUTES);
  const [repeat, setRepeat] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const time = hostWindowFromDraft(day, start, duration);

  useEffect(() => {
    if (preview && previewRooms) return;
    let current = true;
    void supabase.from("sessions").select("id,title").eq("session_format_type", "infinite")
      .or("is_hidden.is.null,is_hidden.eq.false").or("is_private.is.null,is_private.eq.false")
      .or("status.is.null,status.neq.cancelled").order("title").then(({ data, error: failure }) => {
        if (!current) return;
        setRooms(data ?? []);
        if (failure) setError("Could not load 24/7 rooms. Reopen the hosting form to retry.");
        if (preview && data?.[0]) setRoom(data[0].id);
      });
    return () => { current = false; };
  }, [preview, previewRooms]);

  async function save() {
    if (preview || busy || !room || !time || time.endMs <= Date.now()) return;
    setBusy(true);
    setError("");
    const { startMs, endMs } = time;
    try {
      const result = repeat
        ? await supabase.rpc("create_infinite_host_series", {
            p_session_id: room,
            p_slots: Array.from({ length: 7 }, (_, index) => {
              const date = new Date(startMs);
              date.setDate(date.getDate() + index);
              return { starts_at: date.toISOString(), ends_at: new Date(date.getTime() + endMs - startMs).toISOString() };
            }),
          })
        : await supabase.rpc("save_session_booking", {
            p_session_id: room, p_booked_start_time: new Date(startMs).toISOString(),
            p_booked_end_time: new Date(endMs).toISOString(), p_booking_note: null, p_booking_role: "host",
          });
      if (result.error) throw result.error;
      onSaved();
    } catch {
      setError("Could not save hosting time. Check for an existing booking at that time and try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="min-h-0 flex-1 overflow-y-auto px-5 py-5">
      <div className="mx-auto max-w-[560px] space-y-4">
        <div>
          <h3 className="text-lg font-semibold">Choose where you want to host</h3>
          <p className="mt-1 text-sm text-[#606060]">Choose an existing 24/7 room and a time. New to hosting? <a href={HOST_GUIDE_PATH} target="_blank" rel="noreferrer" className="font-semibold underline underline-offset-2">Read the host guide</a>.</p>
        </div>
        <fieldset disabled={busy} className="min-w-0">
          <legend className="mb-2 text-sm font-semibold">24/7 rooms</legend>
          {!rooms?.length && !error && <p role="status" className="text-sm text-[#606060]">{rooms ? "No rooms available" : "Loading rooms…"}</p>}
          {!!rooms?.length && (
            <ul className="max-h-56 space-y-2 overflow-y-auto p-0.5">
              {rooms.map((option) => (
                <li key={option.id}>
                  <label className="group block cursor-pointer">
                    <input type="radio" name="hosting-room" value={option.id} checked={room === option.id} onChange={() => setRoom(option.id)} className="peer sr-only" />
                    <span className="flex min-h-[72px] items-center gap-3 rounded-2xl border border-[#DBD8D8] bg-white px-3 py-2.5 hover:bg-[#F8F8F8] peer-checked:border-[#2F2F2F] peer-checked:bg-[#F5F5F5] peer-focus-visible:ring-2 peer-focus-visible:ring-[#5286F6]">
                      <span aria-hidden="true" className="grid h-11 w-11 shrink-0 place-items-center rounded-full border border-[#E6E6E6] bg-white overflow-hidden text-xs font-bold">
                        <img src="/images/mysession-host-avatar.jpg" alt="" className="h-full w-full object-cover" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm font-semibold sm:text-base">{option.title}</span>
                        <span className="mt-1 block text-xs text-[#606060]">Always open</span>
                      </span>
                      <span aria-hidden="true" className={"shrink-0 rounded-full border border-[#2F2F2F] px-3 py-1.5 text-xs font-semibold transition-colors " + (room === option.id ? "bg-[#2F2F2F] text-white" : "bg-white group-hover:bg-[#2F2F2F] group-hover:text-white group-has-[:focus-visible]:bg-[#2F2F2F] group-has-[:focus-visible]:text-white")}>
                        {room === option.id ? "Selected" : "Select"}
                      </span>
                    </span>
                  </label>
                </li>
              ))}
            </ul>
          )}
        </fieldset>
        {room && <HostTimePicker dayYmd={day} startHhmm={start} durationMinutes={duration} repeatWeek={repeat} busy={[]}
          onDayChange={setDay} onStartChange={setStart} onDurationChange={setDuration} onRepeatWeekChange={setRepeat} />}
        {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
        {preview && <p className="text-xs text-[#606060]">Local preview · saving is disabled</p>}
        <button type="button" disabled={preview || busy || !room || !time || time.endMs <= Date.now()} onClick={() => void save()} className="min-h-11 w-full rounded-full bg-[#2F2F2F] px-4 text-sm font-semibold text-white disabled:opacity-40">
          {busy ? "Saving…" : "Schedule hosting"}
        </button>
      </div>
    </div>
  );
}
