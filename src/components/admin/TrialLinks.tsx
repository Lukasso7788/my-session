import { useEffect, useState } from "react";
import { Check, Copy, Link2 } from "lucide-react";
import { supabase } from "../../lib/supabase";
import { trialDestination, trialUrl } from "../../lib/signupTrial";

type TrialLink = { id: string; label: string; months: number; claims: number; disabled: boolean };

export default function TrialLinks() {
  const [links, setLinks] = useState<TrialLink[]>([]);
  const [label, setLabel] = useState("");
  const [months, setMonths] = useState("3");
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState("");
  const [landing, setLanding] = useState("sessions");
  const [room, setRoom] = useState("");
  const destination = landing === "room" ? room : "/" + landing;
  const invalidRoom = landing === "room" && !trialDestination(room);
  const [confirm, setConfirm] = useState("");

  async function manage(action: "list" | "create" | "disable", id?: string) {
    setBusy(true);
    setError("");
    try {
      const { data, error } = await supabase.rpc("manage_trial_links", {
        p_action: action,
        ...(action === "create" ? { p_label: label.trim(), p_months: Number(months) } : {}),
        ...(id ? { p_id: id } : {}),
      });
      if (error) throw error;
      setLinks(data);
      setConfirm("");
      if (action === "create") setLabel("");
    } catch {
      setError("Couldn’t update trial links. Refresh to check the latest list.");
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => { void manage("list"); }, []);

  async function copy(url: string) {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(url);
      setError("");
    } catch {
      setError("Select the link below and copy it manually.");
    }
  }

  return (
    <section className="mt-6 rounded-3xl border border-[#DDE2DE] bg-white p-5 sm:p-7">
      <h2 className="flex items-center gap-2 text-xl font-bold"><Link2 size={20} />Free Pro trials</h2>
      <p className="mt-2 max-w-2xl text-sm leading-6 text-[#56635D]">
        Anyone with a link can use it to create a new account. Each account gets one trial, starting after signup and email verification. No card or automatic renewal.
      </p>
      <form className="my-5 flex flex-wrap items-end gap-3" onSubmit={event => {
        event.preventDefault();
        if (!busy && label.trim()) void manage("create");
      }}>
        <label className="flex min-w-0 flex-1 basis-56 flex-col gap-1.5 text-sm font-semibold">
          Link name
          <input required maxLength={80} value={label} onChange={e => setLabel(e.target.value)}
            placeholder="Students · Spring semester" className="h-11 rounded-xl border border-[#CED6D0] px-3 font-normal" />
        </label>
        <label className="flex flex-col gap-1.5 text-sm font-semibold">
          Months of Pro
          <input required type="number" min={1} max={36} step={1} value={months} onChange={e => setMonths(e.target.value)}
            className="h-11 w-32 rounded-xl border border-[#CED6D0] px-3 font-normal" />
        </label>
        <button disabled={busy || !label.trim()} className="h-11 rounded-full bg-[#242424] px-5 text-sm font-semibold text-white disabled:opacity-50">Create link</button>
      </form>
      <p className="text-sm text-[#56635D]">We remember visits for 180 days in the same browser. On another device, open the link again before signing up.</p>
      {error && <p role="alert" className="mt-3 text-sm text-red-800">{error} <button className="underline" disabled={busy} onClick={() => void manage("list")}>Refresh</button></p>}
      {!links.length && !error && <p className="mt-6 text-sm">{busy ? "Loading…" : "No trial links yet."}</p>}
      {links.some(link => !link.disabled) && (
        <fieldset className="mt-5 rounded-2xl bg-slate-50 p-4 text-sm">
          <legend className="px-1 font-semibold">Where should the copied links open?</legend>
          <div className="flex flex-wrap gap-3">
            <select aria-label="Link destination" value={landing} onChange={e => setLanding(e.target.value)}
              className="h-11 rounded-xl border border-[#CED6D0] bg-white px-3">
              <option value="sessions">Sessions</option>
              <option value="room">Specific room</option>
              <option value="register">Registration</option>
            </select>
            {landing === "room" && (
              <input aria-label="Room URL or path" placeholder="/255 or https://mysession.club/255"
                value={room} onChange={e => setRoom(e.target.value)}
                className="h-11 min-w-0 flex-1 basis-64 rounded-xl border border-[#CED6D0] px-3" />
            )}
          </div>
          <p className="mt-2 text-xs text-[#56635D]">
            {invalidRoom ? "Enter a MySession room link or path, such as /255." : "The same trial works at every destination. Previously shared links still work."}
          </p>
        </fieldset>
      )}
      {links.map(link => {
        const url = trialUrl(link.id, destination);
        return (
          <div key={link.id} className="mt-5 flex flex-wrap items-center gap-3 border-t border-[#E0E5E2] pt-5 text-sm">
            <div className="min-w-0 flex-1 basis-64">
              <strong className="break-words">{link.label}</strong>
              <span className="ml-2 text-[#53605C]">{link.months} {link.months === 1 ? "month" : "months"} · {link.claims} activated</span>
              {!link.disabled && url && <input readOnly aria-label={link.label + " URL"} value={url} onFocus={e => e.target.select()}
                className="mt-1 block w-full truncate bg-transparent text-xs text-[#385C88]" />}
            </div>
            {link.disabled ? <span className="text-[#62716A]">Disabled</span> : confirm === link.id ? (
              <div className="flex flex-wrap items-center gap-3">
                <span>Existing trials will continue.</span>
                <button disabled={busy} onClick={() => void manage("disable", link.id)} className="font-semibold text-red-700">Confirm disable</button>
                <button onClick={() => setConfirm("")}>Cancel</button>
              </div>
            ) : (
              <>
                <button disabled={!url} className="flex items-center gap-2 rounded-full border px-4 py-2 font-semibold hover:bg-slate-50 disabled:opacity-50" onClick={() => void copy(url)}>
                  {copied === url ? <><Check size={15}/>Copied</> : <><Copy size={15}/>Copy link</>}
                </button>
                <button disabled={busy} onClick={() => setConfirm(link.id)} className="px-2 py-2 text-red-700">Disable</button>
              </>
            )}
          </div>
        );
      })}
    </section>
  );
}
