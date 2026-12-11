import { useCallback, useEffect, useState } from "react";
import { supabase } from "../lib/supabase";

type Status = "pending" | "approved" | "rejected" | "inactive";
type Application = {
  user_id: string;
  name: string | null;
  title: string;
  starts_at: string;
  ends_at: string;
  has_camera: boolean;
  has_microphone: boolean;
  status: Status;
  hosting_seconds_this_month?: number;
  hosting_seconds_last_month?: number;
};

const HOSTING_TARGET_SECONDS = 15 * 3600;
const formatHours = (seconds: number) => `${Math.floor(seconds / 3600)}h ${Math.floor((seconds % 3600) / 60)}m`;

export default function AdminHostingApplications() {
  const [applications, setApplications] = useState<Application[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  const load = useCallback(async () => {
    setBusy(true);
    const { data, error } = await supabase.rpc("admin_hosting_applications");
    setBusy(false);
    if (error) setMessage("Could not load hosting applications.");
    else setApplications(data as Application[]);
  }, []);

  useEffect(() => { void load(); }, [load]);

  async function review(application: Application, decision: Exclude<Status, "pending">) {
    if (decision === "inactive" && !window.confirm("Remove this host’s complimentary Pro access and free their place?")) return;
    setBusy(true);
    setMessage("");
    const { error } = await supabase.rpc("admin_review_hosting_application", {
      applicant: application.user_id, decision,
    });
    if (error) {
      setBusy(false);
      setMessage(error.message);
      return;
    }
    setMessage(decision === "inactive" ? "Host access removed." : `Application ${decision}.`);
    window.dispatchEvent(new Event("mysession:admin-work-changed"));
    await load();
  }

  const occupied = applications?.filter((application) => application.status === "approved").length;
  const actionClass = "rounded-full border border-black/15 px-3 py-1.5 font-medium hover:bg-black/5 disabled:opacity-50";
  return (
    <section className="my-5 rounded-[24px] border border-black/10 bg-white p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold">Hosting applications</h2>
        {occupied !== undefined && <span className="text-sm">{10 - occupied} of 10 host places available</span>}
        <button type="button" className={actionClass} disabled={busy} onClick={() => { setMessage(""); void load(); }}>Refresh</button>
      </div>
      {message && <p role="status" className="mt-3 text-sm">{message}</p>}
      {!applications && busy && <p className="mt-3 text-sm">Loading applications…</p>}
      {applications?.length === 0 && <p className="mt-3 text-sm text-black/65">No hosting applications yet.</p>}
      {applications?.map((application) => (
        <article key={application.user_id} className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-black/10 pt-3 text-sm">
          <div>
            <h3 className="font-semibold">{application.title} · {application.name || application.user_id}</h3>
            <p>{new Date(application.starts_at).toLocaleString()} – {new Date(application.ends_at).toLocaleString()}</p>
            <p className="text-black/65">Camera {application.has_camera ? "yes" : "no"} · Microphone {application.has_microphone ? "yes" : "no"} · {application.status}</p>
            {application.status === "approved" && application.hosting_seconds_this_month !== undefined && (
              <div className="mt-2 text-xs text-black/65">
                <p>
                  This month: <strong>{formatHours(application.hosting_seconds_this_month)} / 15h</strong>
                  {" · "}{application.hosting_seconds_this_month >= HOSTING_TARGET_SECONDS ? "Target met" : `${formatHours(HOSTING_TARGET_SECONDS - application.hosting_seconds_this_month)} remaining`}
                </p>
                <p>Last month: {formatHours(application.hosting_seconds_last_month ?? 0)} · Kyiv time</p>
              </div>
            )}
          </div>
          <div className="flex flex-wrap gap-2">
            {application.status === "pending" && <>
              <button type="button" className={actionClass} disabled={busy || occupied === 10} onClick={() => void review(application, "approved")}>Approve</button>
              <button type="button" className={actionClass} disabled={busy} onClick={() => void review(application, "rejected")}>Reject</button>
            </>}
            {application.status === "approved" && <button type="button" className={actionClass} disabled={busy} onClick={() => void review(application, "inactive")}>Remove host status</button>}
          </div>
        </article>
      ))}
    </section>
  );
}
