import { useEffect, useId, useRef, useState } from "react";
import { ArrowRight, CreditCard, X } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { supabase } from "../lib/supabase";
import type { EntitlementState } from "../lib/entitlements";

type PaywallModalProps = {
    open: boolean;
    onClose: () => void;
    state?: EntitlementState | null;
};

export default function PaywallModal({ open, onClose, state }: PaywallModalProps) {
    const navigate = useNavigate();
    const dialogRef = useRef<HTMLDialogElement>(null);
    const titleId = useId();
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");
    const access = state?.hostingAccess;
    const canExtend = !state?.isUnlimited && !state?.entitlement?.force_paywall &&
        access?.trialExtended === false && Date.parse(access.trialEndsAt) <= Date.now();

    useEffect(() => {
        if (!open) return;
        const dialog = dialogRef.current;
        dialog?.showModal();
        return () => dialog?.close();
    }, [open]);

    async function extendTrial() {
        setBusy(true);
        setError("");
        try {
            const { error } = await supabase.rpc("extend_hosting_trial");
            if (error) throw error;
            window.location.reload();
        } catch {
            setError("We couldn't extend your trial. Please try again.");
            setBusy(false);
        }
    }

    function close() {
        setError("");
        onClose();
    }

    if (!open) return null;

    return (
        <dialog
            ref={dialogRef}
            aria-labelledby={titleId}
            onCancel={(event) => { event.preventDefault(); if (!busy) close(); }}
            className="m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-[640px] overflow-y-auto rounded-[28px] bg-white p-5 font-inter text-[#2F2F2F] backdrop:bg-black/45 sm:p-7"
        >
            <div className="flex items-start justify-between gap-3">
                <div>
                    <h2 id={titleId} className="text-2xl font-bold tracking-tight sm:text-[28px]">Subscribe or host for free</h2>
                    <p className="mt-2 text-sm text-[#606060]">Your free access has ended. Choose how to keep joining sessions.</p>
                </div>
                <button type="button" aria-label="Close" disabled={busy} onClick={close} className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-[#F4F4F4] hover:bg-[#EAEAEA]">
                    <X size={18} aria-hidden="true" />
                </button>
            </div>
            <div className="mt-5 grid gap-3 sm:grid-cols-2">
                <div className="flex flex-col rounded-2xl border border-[#E4E4E4] p-4">
                    <CreditCard size={20} aria-hidden="true" />
                    <h3 className="mt-2 text-lg font-semibold">Subscribe</h3>
                    <p className="mb-4 mt-1 text-sm leading-relaxed text-[#606060]">Get full access with a paid MySession plan.</p>
                    <button disabled={busy} type="button" onClick={() => navigate("/pricing")} className="mt-auto inline-flex min-h-11 items-center justify-center gap-2 rounded-full bg-[#2F2F2F] px-4 text-sm font-semibold text-white hover:bg-black">
                        See plans <ArrowRight size={16} aria-hidden="true" />
                    </button>
                </div>
                <div className="flex flex-col rounded-2xl border border-[#DCE8FF] bg-[#F7FAFF] p-4 text-[#2F2F2F]">
                    <span aria-hidden="true" className="h-5 w-5 bg-[#5286F6] [mask:url(/icons/host-a-time.svg)_center/contain_no-repeat]" />
                    <h3 className="mt-2 text-lg font-semibold">Host for free</h3>
                    <p className="mb-4 mt-1 text-sm leading-relaxed text-[#606060]">Apply to host. Approved hosts get Pro for free while they actively host.</p>
                    <button disabled={busy} type="button" onClick={() => navigate("/pricing?hosting=1")} className="mt-auto inline-flex min-h-11 items-center justify-center gap-2 rounded-full bg-[#5286F6] px-4 text-sm font-semibold text-white hover:bg-[#4678E4]">
                        Apply to host a session <ArrowRight size={16} aria-hidden="true" />
                    </button>
                </div>
            </div>
            {canExtend && (
                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[#EAEAEA] pt-4">
                    <p className="text-sm text-[#606060]">Need more time to decide?</p>
                    <button type="button" disabled={busy} onClick={() => void extendTrial()} className="min-h-10 rounded-full border border-[#DEDEDE] px-4 text-sm font-semibold hover:bg-[#F5F5F5] disabled:opacity-60">
                        {busy ? "Extending..." : "Extend trial by 7 days"}
                    </button>
                </div>
            )}
            {error && <p role="alert" className="mt-3 text-sm text-red-700">{error}</p>}
        </dialog>
    );
}
