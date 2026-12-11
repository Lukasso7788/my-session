import { useEffect, useState } from "react";
import { supabase } from "../lib/supabase";
import { HOST_GUIDE_PATH } from "../lib/hostGuideLinks";
import { HOST_DEFAULT_DURATION_MINUTES, hostWindowFromDraft, toYmd } from "../lib/hostTimePicker";
import HostTimePicker from "./HostTimePicker";

type Room = { id: string; title: string };

export default function CreateRoomHosting({ preview, onSaved }: { preview: boolean; onSaved: () => void }) {
  const [rooms, setRooms] = useState<Room[] | null>(null);
  const [room, setRoom] = useState("");
  const [initialStart] = useState(() => new Date(Math.ceil((Date.now() + 60_000) / 900_000) * 900_000));
  const [day, setDay] = useState(() => toYmd(initialStart));
  const [start, setStart] = useState(() => `${String(initialStart.getHours()).padStart(2, "0")}:${String(initialStart.getMinutes()).padStart(2, "0")}`);
  const [duration, setDuration] = useState(HOST_DEFAULT_DURATION_MINUTES);
  const [repeat, setRepeat] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const time = hostWindowFromDraft(day, start, duration);

  useEffect(() => {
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
  }, [preview]);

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
        <label className="block text-sm font-semibold">24/7 room
          <select value={room} disabled={!rooms?.length || busy} onChange={(event) => setRoom(event.target.value)} className="mt-1.5 block min-h-11 w-full rounded-xl border border-black/15 bg-white px-3">
            <option value="" disabled>{!rooms ? "Loading rooms…" : rooms.length ? "Choose a room" : "No rooms available"}</option>
            {rooms?.map((option) => <option key={option.id} value={option.id}>{option.title}</option>)}
          </select>
        </label>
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
