import { useEffect, useState } from "react";
import { ArrowLeft, ChevronRight } from "lucide-react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import {
  ensurePushSubscription,
  getPushPermission,
  hasPushSubscription,
  pushSupported,
  showPushEnabledTestNotification,
} from "../lib/pushNotifications";
import { supabase } from "../lib/supabase";
import AccountSubscriptionSection from "../components/AccountSubscriptionSection";

function errorMessage(error: unknown, fallback: string) {
  return error instanceof Error ? error.message : String(error || fallback);
}

export default function ProfileSettingsPage() {
  const navigate = useNavigate();
  const [sectionHash, setSectionHash] = useState(() => window.location.hash);

  useEffect(() => {
    const onHashChange = () => setSectionHash(window.location.hash);
    window.addEventListener("hashchange", onHashChange);
    return () => window.removeEventListener("hashchange", onHashChange);
  }, []);
  const { user, loading } = useAuth();
  const [presencePushEnabled, setPresencePushEnabled] = useState(true);
  const [pushPermission, setPushPermission] = useState<string>(() => getPushPermission());
  const [deviceSubscribed, setDeviceSubscribed] = useState<boolean | null>(null);
  const [pushPreferenceBusy, setPushPreferenceBusy] = useState(false);
  const [pushTestBusy, setPushTestBusy] = useState(false);
  const [pushPreferenceMessage, setPushPreferenceMessage] = useState("");

  useEffect(() => {
    if (!loading && !user) navigate("/login", { replace: true });
  }, [loading, navigate, user]);

  useEffect(() => {
    if (!user?.id) return;
    let cancelled = false;

    const loadSettings = async () => {
      const [{ data, error }, subscribed] = await Promise.all([
        supabase
          .from("notification_preferences")
          .select("focus_presence_push_enabled")
          .eq("user_id", user.id)
          .maybeSingle(),
        hasPushSubscription().catch(() => false),
      ]);

      if (cancelled) return;
      setPushPermission(getPushPermission());
      setDeviceSubscribed(subscribed);

      if (error) {
        console.warn("Failed to load push preference; using default-on:", error);
        setPresencePushEnabled(true);
        return;
      }

      setPresencePushEnabled(data?.focus_presence_push_enabled !== false);
    };

    void loadSettings();
    return () => {
      cancelled = true;
    };
  }, [user?.id]);


  const enableOnThisDevice = async () => {
    await ensurePushSubscription();
    setPushPermission(getPushPermission());
    setDeviceSubscribed(true);
    setPushPreferenceMessage("Notifications are enabled on this device.");
    await showPushEnabledTestNotification();
  };

  const handlePresencePushToggle = async () => {
    if (!user?.id || pushPreferenceBusy) return;
    const nextEnabled = !presencePushEnabled;
    setPushPreferenceBusy(true);
    setPushPreferenceMessage("");

    try {
      const { error } = await supabase.from("notification_preferences").upsert(
        {
          user_id: user.id,
          focus_presence_push_enabled: nextEnabled,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "user_id" },
      );

      if (error) throw error;
      setPresencePushEnabled(nextEnabled);

      if (!nextEnabled) {
        setPushPreferenceMessage("Focus room activity notifications are off.");
        return;
      }

      try {
        await enableOnThisDevice();
      } catch (error) {
        setPushPermission(getPushPermission());
        setDeviceSubscribed(false);
        setPushPreferenceMessage(
          errorMessage(error, "Allow notifications in your browser to receive them on this device."),
        );
      }
    } catch (error) {
      setPushPreferenceMessage(errorMessage(error, "Could not update notification settings."));
    } finally {
      setPushPreferenceBusy(false);
    }
  };

  const handleEnablePushOnDevice = async () => {
    if (pushPreferenceBusy) return;
    setPushPreferenceBusy(true);
    setPushPreferenceMessage("");

    try {
      await enableOnThisDevice();
    } catch (error) {
      setPushPermission(getPushPermission());
      setDeviceSubscribed(false);
      setPushPreferenceMessage(
        errorMessage(error, "Allow notifications in your browser to receive them on this device."),
      );
    } finally {
      setPushPreferenceBusy(false);
    }
  };

  const handleSendTestPush = async () => {
    if (pushTestBusy) return;
    setPushTestBusy(true);
    setPushPreferenceMessage("");

    try {
      await ensurePushSubscription();
      setPushPermission(getPushPermission());
      setDeviceSubscribed(true);

      const { data } = await supabase.auth.getSession();
      const token = data.session?.access_token;
      if (!token) throw new Error("Please sign in again before testing push notifications.");

      const response = await fetch("/api/push/send-host-session", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ action: "user_test" }),
      });
      const payload = await response.json().catch(() => ({}));

      if (!response.ok || !payload?.ok) {
        throw new Error(
          payload?.details || payload?.reason || payload?.error || "The server could not send a test push.",
        );
      }

      setPushPreferenceMessage(
        `Test push sent to ${Number(payload.sent || 0)} of ${Number(payload.subscriptions || 0)} subscribed devices.`,
      );
    } catch (error) {
      setPushPreferenceMessage(errorMessage(error, "Could not send the test push."));
    } finally {
      setPushTestBusy(false);
    }
  };

  if (loading || !user) {
    return <main className="min-h-screen bg-white" />;
  }

  const deviceStatus = !pushSupported()
    ? "Push notifications are not supported on this device."
    : pushPermission === "denied"
      ? "Blocked by the browser. Allow notifications in this site's browser settings."
      : !presencePushEnabled
        ? "Turn this on whenever you want to hear about active focus rooms."
        : deviceSubscribed
          ? "Ready on this device."
          : pushPermission === "granted"
            ? "Browser access is allowed. Finish setting up this device."
            : "Allow notifications once on this device to start receiving them.";

  return (
    <main className="min-h-screen bg-white px-4 py-8 text-[#2F2F2F] sm:px-6 sm:py-12">
      <div className="mx-auto max-w-5xl">
        <Link to="/profile" className="inline-flex min-h-10 items-center gap-2 text-sm text-black/65 hover:text-black">
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Back to profile
        </Link>
        <h1 className="mt-3 text-2xl font-bold tracking-[-0.03em] sm:text-[30px] sm:leading-tight">Settings</h1>

        <div className="mt-6 grid items-start gap-5 md:grid-cols-[13rem_minmax(0,1fr)] md:gap-8">
          <nav aria-label="Settings sections" className="grid grid-cols-3 gap-1 md:sticky md:top-24 md:grid-cols-1">
            {[
              { id: "account", label: "Account" },
              { id: "notifications", label: "Notifications" },
              { id: "subscription", label: "Subscription" },
            ].map(({ id, label }) => {
              const current = sectionHash === `#${id}` || (!sectionHash && id === "account");
              return (
                <a
                  key={id}
                  href={`#${id}`}
                  aria-current={current ? "location" : undefined}
                  className={`relative flex min-h-12 flex-col items-center justify-center gap-1 rounded-xl px-1 text-xs font-semibold transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#5286F6] sm:flex-row sm:gap-2 sm:text-sm md:justify-start md:px-3 ${current ? "bg-[#F6F6F6] before:absolute before:inset-y-2 before:left-0 before:w-[3px] before:rounded-full before:bg-[#5286F6]" : "hover:bg-[#F2F2F2]"}`}
                >
                  <img src={`/icons/settings-${id}.svg`} alt="" className="h-4 w-4 shrink-0 object-contain" />
                  {label}
                </a>
              );
            })}
          </nav>

          <div className="min-w-0 space-y-8">
            <section id="account" aria-labelledby="account-title" className="scroll-mt-24">
              <h2 id="account-title" className="px-4 pb-2 pt-4 text-lg font-semibold sm:px-5">Account</h2>
              <Link to="/profile" className="flex min-h-16 items-center gap-3 rounded-xl px-4 py-3 transition hover:bg-[#F5F5F5] sm:px-5">
                <img src="/icons/settings-account.svg" alt="" className="h-5 w-5 shrink-0" />
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold">Profile details</span>
                  <span className="block text-xs leading-5 text-black/65">Name, avatar and bio</span>
                </span>
                <ChevronRight className="h-4 w-4 shrink-0 text-black/55" aria-hidden="true" />
              </Link>
            </section>

            <section id="notifications" aria-labelledby="notifications-title" className="scroll-mt-24">
              <h2 id="notifications-title" className="px-4 pb-2 pt-4 text-lg font-semibold sm:px-5">Notifications</h2>
              <div className="px-4 pb-4 pt-2 sm:px-5">
                <div className="flex items-start justify-between gap-3 sm:items-center">
                  <div className="max-w-2xl">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-[16px] font-semibold">Focus room activity</h3>
                    </div>
                    <p className="mt-1 text-[13px] leading-5 text-black/55">
                      Get updates such as “5 people are focusing right now in 25/5 Pomodoro.”
                    </p>
                    <p className="mt-2 text-[12px] text-black/65">{deviceStatus}</p>
                    {pushPreferenceMessage ? (
                      <p role="status" className="mt-2 text-[12px] font-medium text-[#2F2F2F]">{pushPreferenceMessage}</p>
                    ) : null}
                  </div>

                  <div className="flex shrink-0 flex-col-reverse items-end gap-2 sm:flex-row sm:items-center">
                    {presencePushEnabled && deviceSubscribed ? (
                      <button
                        type="button"
                        onClick={handleSendTestPush}
                        disabled={pushTestBusy || pushPreferenceBusy}
                        className="inline-flex h-9 items-center rounded-full border border-[#2F2F2F] px-3 text-xs font-medium transition hover:bg-[#2F2F2F] hover:text-white disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        {pushTestBusy ? "Sending test…" : "Send test push"}
                      </button>
                    ) : null}

                    {presencePushEnabled &&
                    pushSupported() &&
                    pushPermission !== "denied" &&
                    deviceSubscribed === false ? (
                      <button
                        type="button"
                        onClick={handleEnablePushOnDevice}
                        disabled={pushPreferenceBusy}
                        className="inline-flex h-9 items-center rounded-full border border-[#2F2F2F] px-3 text-xs font-medium transition hover:bg-[#2F2F2F] hover:text-white disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        Enable on this device
                      </button>
                    ) : null}

                    <button
                      type="button"
                      role="switch"
                      aria-checked={presencePushEnabled}
                      aria-label="Focus room activity push notifications"
                      onClick={handlePresencePushToggle}
                      disabled={pushPreferenceBusy}
                      className={`relative inline-flex h-9 w-14 items-center rounded-full border transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
                        presencePushEnabled ? "border-[#5286F6] bg-[#5286F6]" : "border-gray-300 bg-gray-200"
                      }`}
                    >
                      <span
                        className={`inline-block h-7 w-7 rounded-full bg-white shadow-sm transition-transform ${
                          presencePushEnabled ? "translate-x-[22px]" : "translate-x-[3px]"
                        }`}
                      />
                    </button>
                  </div>
                </div>
              </div>

              <Link to="/settings/email" className="flex min-h-16 items-center gap-3 rounded-xl px-4 py-3 transition hover:bg-[#F5F5F5] sm:px-5">
                <img src="/icons/settings-email.svg" alt="" className="h-5 w-5 shrink-0" />
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold">Email preferences</span>
                  <span className="block text-xs leading-5 text-black/65">Reminders, recaps and product updates</span>
                </span>
                <ChevronRight className="h-4 w-4 shrink-0 text-black/55" aria-hidden="true" />
              </Link>
            </section>

            <AccountSubscriptionSection userId={user.id} />

          </div>
        </div>
      </div>
    </main>
  );
}
