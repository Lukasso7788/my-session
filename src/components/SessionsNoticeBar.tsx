import { useEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useNavigate } from "react-router-dom";
import { ArrowUpRight, X } from "lucide-react";
import { HEADER_NOTICE_SLOT_ID } from "../lib/headerNoticeSlot";
import type { PrioritySlots } from "../lib/hostPrioritySlots";

import { trialTitle } from "../hooks/useSignupTrial";

export type SessionsNotice = "hosts" | "community" | "support" | "trial";

type Props = {
  notice: SessionsNotice | null;
  invitation: { link: string; months: number } | null;
  slots: PrioritySlots;
  whatsappUrl: string;
  discordUrl: string;
  onApplyToHost: () => void;
  onDismiss: (notice: SessionsNotice) => void;
  onJoinedCommunity: () => void;
};

// One pinned line under the header (same layout as FreeSessionsNotice) instead
// of popups. The page decides which single notice is due.
export default function SessionsNoticeBar(props: Props) {
  const [slot, setSlot] = useState<HTMLElement | null>(null);

  useEffect(() => {
    setSlot(document.getElementById(HEADER_NOTICE_SLOT_ID));
  }, []);

  if (!props.notice || !slot) return null;
  return createPortal(<NoticeLine {...props} notice={props.notice} />, slot);
}

// Only the hosts line keeps a color; the others are neutral white and #2F2F2F.
const HOSTS_ACCENT = "#5286F6";

function NoticeLine({ notice, invitation, slots, whatsappUrl, discordUrl, onApplyToHost, onDismiss, onJoinedCommunity }: Props & { notice: SessionsNotice }) {
  const navigate = useNavigate();
  const isHosts = notice === "hosts";
  const openCommunity = (url: string) => {
    onJoinedCommunity();
    window.open(url, "_blank", "noopener,noreferrer");
  };

  let icon: ReactNode = null;
  let title: string;
  let body: ReactNode;
  let actions: ReactNode;

  if (notice === "trial") {
    if (!invitation) return null;
    title = trialTitle(invitation.months);
    body = "Create a new account to activate your trial. No card or automatic renewal.";
    actions = (
      <button type="button" onClick={() => navigate("/register?trial=" + invitation.link)}
        className={primaryCls + " bg-[#242424]"}>
        Create account <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
      </button>
    );
  } else if (notice === "hosts") {
    icon = <MegaphoneIcon />;
    title = "We're looking for hosts";
    body = (
      <>
        Host a session. Priority slots: <b className="whitespace-nowrap font-semibold">{slots.start}–{slots.end}</b> your time
        {slots.isKyiv ? "" : <> <span className="whitespace-nowrap">(06:00–16:00 Kyiv)</span></>}.
      </>
    );
    actions = (
      <button type="button" onClick={onApplyToHost} className={primaryCls} style={{ background: HOSTS_ACCENT }}>
        Create a session <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
      </button>
    );
  } else if (notice === "community") {
    title = "Join the MySession community";
    body = <>Session reminders, updates and an easier way to find people to focus with.</>;
    actions = (
      <>
        <button type="button" onClick={() => openCommunity(whatsappUrl)} className={secondaryCls}>WhatsApp</button>
        <button type="button" onClick={() => openCommunity(discordUrl)} className={secondaryCls}>Discord</button>
      </>
    );
  } else {
    title = "Support MySession";
    body = <>A small independent platform. Your support covers video, hosting and new features.</>;
    actions = (
      <>
        <button type="button" onClick={() => navigate("/pricing")} className={secondaryCls}>Card / Stripe</button>
        <button type="button" onClick={() => navigate("/pricing?payment=india_upi")} className={secondaryCls}>India / UPI</button>
      </>
    );
  }

  // Icon, message and buttons on one line; it only wraps on narrow screens.
  return (
    <aside
      aria-label={title}
      className={`relative -mb-px flex w-full flex-wrap items-center justify-center gap-x-5 gap-y-2 border-b border-t border-t-borderGray py-2 pl-4 pr-12 font-inter text-brandBlack ${isHosts ? "" : "border-b-borderGray bg-white"}`}
      style={isHosts ? { borderBottomColor: HOSTS_ACCENT, background: `${HOSTS_ACCENT}33` } : undefined}
    >
      <p className="flex min-w-0 items-center gap-2.5 text-[13.5px] leading-snug">
        {icon ? <span className="shrink-0" style={{ color: HOSTS_ACCENT }} aria-hidden="true">{icon}</span> : null}
        <span>
          <b className="font-semibold">{title}.</b> <span className="text-brandBlack/75">{body}</span>
        </span>
      </p>
      <div className="flex shrink-0 items-center gap-2">{actions}</div>
      <button
        type="button"
        onClick={() => onDismiss(notice)}
        className="absolute right-3 top-1/2 inline-flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full text-brandBlack/50 transition hover:bg-black/5 hover:text-brandBlack"
        aria-label="Dismiss"
      >
        <X className="h-4 w-4" />
      </button>
    </aside>
  );
}

// public/icons/megaphone.svg, tinted with the line's accent color.
function MegaphoneIcon() {
  const mask = "url(/icons/megaphone.svg) center / contain no-repeat";
  return <span className="block h-5 w-5" style={{ background: "currentColor", WebkitMask: mask, mask }} />;
}

const primaryCls =
  "inline-flex min-h-9 items-center justify-center gap-1.5 rounded-full px-4 text-[13px] font-semibold text-white transition hover:brightness-95";
const secondaryCls =
  "inline-flex min-h-9 items-center justify-center rounded-full border border-brandBlack bg-white px-4 text-[13px] font-semibold text-brandBlack transition hover:bg-brandBlack hover:text-white";
