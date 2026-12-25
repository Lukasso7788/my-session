import ProductPlansSection from "../components/ProductPlansSection";
import React, { useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { supabase } from "../lib/supabase";
import { useAuth } from "../context/AuthContext";

export default function FocusShieldPage() {
    const [searchParams] = useSearchParams();
    const desktopConnectNonce = String(searchParams.get("desktopConnect") || "").trim();
    const protocolSignIn = searchParams.get("desktopTransport") === "protocol";
    const { user, loading: authLoading } = useAuth();
    const [handoffBusy, setHandoffBusy] = useState(false);
    const [handoffMessage, setHandoffMessage] = useState("");
    const handoffCode = useRef<{ nonce: string; code: string; createdAt: number } | null>(null);
    const [desktopConnectState, setDesktopConnectState] = useState<
        "idle" | "connecting" | "login-required" | "connected" | "failed" | "ready"
    >("idle");

    useEffect(() => {
        if (!/^[a-f0-9]{48}$/i.test(desktopConnectNonce)) return;
        if (authLoading) return;
        let cancelled = false;

        const connectDesktop = async () => {
            setDesktopConnectState("connecting");
            const { data } = await supabase.auth.getSession();
            if (cancelled) return;
            const session = data.session;
            if (!session) {
                if (!cancelled) setDesktopConnectState("login-required");
                return;
            }
            if (protocolSignIn) { setDesktopConnectState("ready"); return; }

            try {
                const response = await fetch("http://127.0.0.1:43117/v1/connect", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                        nonce: desktopConnectNonce,
                        supabaseUrl: String(import.meta.env.VITE_SUPABASE_URL || ""),
                        anonKey: String(import.meta.env.VITE_SUPABASE_ANON_KEY || ""),
                        accessToken: session.access_token,
                        refreshToken: session.refresh_token,
                        expiresAt: session.expires_at,
                        user: {
                            id: session.user.id,
                            email: session.user.email || "",
                            user_metadata: session.user.user_metadata || {},
                        },
                    }),
                });
                if (!response.ok) throw new Error("desktop_pairing_failed");
                if (!cancelled) setDesktopConnectState("connected");
            } catch {
                if (!cancelled) setDesktopConnectState("failed");
            }
        };

        void connectDesktop();
        return () => { cancelled = true; };
    }, [desktopConnectNonce, protocolSignIn, authLoading, user?.id]);

    const desktopRedirect = `/focus-shield?desktopConnect=${encodeURIComponent(desktopConnectNonce)}${protocolSignIn ? "&desktopTransport=protocol" : ""}`;
    const finishDesktopSignIn = async (copy = false) => {
        if (handoffBusy) return;
        setHandoffBusy(true);
        setHandoffMessage("");
        try {
            let code = handoffCode.current?.nonce === desktopConnectNonce && Date.now() - handoffCode.current.createdAt < 9 * 60_000 ? handoffCode.current.code : "";
            if (!code) {
                const { data } = await supabase.auth.getSession();
                if (!data.session) { setDesktopConnectState("login-required"); return; }
                const response = await fetch("/api/focusshield-handoff", {
                    method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${data.session.access_token}` },
                    body: JSON.stringify({ challenge: desktopConnectNonce }), signal: AbortSignal.timeout(15000),
                });
                if (!response.ok) throw Error("handoff_failed");
                const result = await response.json();
                if (!/^FS1\.[A-Za-z0-9_-]{40,8000}$/.test(result.code || "")) throw Error("invalid_handoff");
                code = result.code;
                handoffCode.current = { nonce: desktopConnectNonce, code, createdAt: Date.now() };
            }
            if (copy) {
                await navigator.clipboard.writeText(code);
                setHandoffMessage("Code copied. In FocusShield, open ‘Browser did not open FocusShield?’ and paste it to finish sign-in.");
            } else {
                window.location.assign(`focusshield://connect?code=${encodeURIComponent(code)}`);
                setHandoffMessage("Confirm Open FocusShield in your browser, then return to the app. If it does not open, copy the one-time code below.");
            }
        } catch { setHandoffMessage("Could not finish sign-in. Check your connection and try again. If the sign-in is over 10 minutes old, start again from FocusShield."); }
        finally { setHandoffBusy(false); }
    };

    return (
        <main className="min-h-screen bg-[#f5f6f8] text-[#202124]">
            <div className="mx-auto max-w-6xl px-5 py-8 sm:px-8 md:py-12">
                <nav className="mb-10 flex items-center justify-between" aria-label="FocusShield navigation">
                    <Link to="/" className="text-base font-semibold text-[#5286f6]">MySession</Link>
                    <Link to="/sessions" className="rounded-full border border-gray-300 bg-white px-4 py-2 text-sm font-medium hover:bg-gray-50">Back to MySession</Link>
                </nav>
                {desktopConnectState !== "idle" && (
                    <section className="mb-8 rounded-[24px] border border-[#BEEBC1] bg-[#F1FCF2] px-6 py-5 text-[#173D1A]">
                        {desktopConnectState === "connecting" && (
                            <><div className="font-semibold">Connecting FocusShield Desktop…</div><p className="mt-1 text-sm opacity-75">Keep the desktop app open for a moment.</p></>
                        )}
                        {desktopConnectState === "ready" && (
                            <><div className="font-semibold">Finish signing in to FocusShield</div><p className="mt-1 text-sm opacity-75">Signed in as {user?.email || "your MySession account"}. Open the app to connect this computer.</p><div className="mt-3 flex flex-wrap gap-3"><button type="button" disabled={handoffBusy} onClick={() => void finishDesktopSignIn()} className="rounded-xl bg-[#5286f6] px-4 py-2 text-sm font-semibold text-white disabled:opacity-60">{handoffBusy ? "Preparing sign-in…" : "Open FocusShield"}</button><button type="button" disabled={handoffBusy} onClick={() => void finishDesktopSignIn(true)} className="rounded-xl border border-current px-4 py-2 text-sm font-semibold disabled:opacity-60">Copy one-time sign-in code</button></div><p role="status" className="mt-3 text-sm">{handoffMessage}</p></>
                        )}
                        {desktopConnectState === "connected" && (
                            <><div className="font-semibold">FocusShield Desktop is connected</div><p className="mt-1 text-sm opacity-75">You can close this tab. Policies will now synchronize between your computers.</p></>
                        )}
                        {desktopConnectState === "login-required" && (
                            <>
                                <div className="font-semibold">Log in to connect this computer</div>
                                <p className="mt-1 text-sm opacity-75">Use your existing Discord, Google, or email MySession account.</p>
                                <Link to={`/login?redirect=${encodeURIComponent(desktopRedirect)}`} className="mt-3 inline-flex rounded-xl bg-[#1F2A21] px-4 py-2 text-sm font-semibold text-white">Log in to MySession</Link>
                            </>
                        )}
                        {desktopConnectState === "failed" && (
                            <><div className="font-semibold">Could not reach FocusShield Desktop</div><p className="mt-1 text-sm opacity-75">Open the desktop app and try connecting again. The pairing code can only be used once.</p></>
                        )}
                    </section>
                )}
                <header className="mb-9 flex max-w-3xl flex-col gap-5 sm:flex-row sm:items-center">
                    <img src="/icons/focusshield-logo.png" className="h-20 w-20 shrink-0 sm:h-24 sm:w-24" alt="" />
                    <div>
                        <p className="text-sm font-semibold text-[#4678d8]">Distraction blocker</p>
                        <h1 className="mt-1 text-4xl font-semibold tracking-tight sm:text-5xl">AI Focus Shield</h1>
                        <p className="mt-4 text-lg leading-8 text-gray-600">A full AI assistant for the work in front of you. It blocks the apps and websites that pull you away, talks the task through, and uses your MySession tasks. For Windows, by MySession.</p>
                    </div>
                </header>

                <section className="grid gap-5 lg:grid-cols-[1.35fr_1fr]" aria-label="Download FocusShield">
                    <article className="rounded-3xl bg-[#202b43] p-7 text-white sm:p-8" aria-labelledby="desktop-download-title">
                        <img src="/icons/focusshield-logo.png" className="h-14 w-14" alt="" />
                        <p className="mt-5 text-sm font-medium text-[#b6ceff]">AI assistant and distraction blocker</p>
                        <h2 id="desktop-download-title" className="mt-3 text-3xl font-semibold">Stay with the work.</h2>
                        <a href="https://github.com/Lukasso7788/focus-shield-releases/releases/download/v0.4.35/FocusShield-Setup-0.4.35.exe?download=1" className="mt-7 inline-flex items-center justify-center rounded-full bg-[#5286f6] px-6 py-3.5 text-base font-semibold text-white transition hover:bg-[#4477e3] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white">Download AI Focus Shield for Windows</a>
                        <p className="mt-4 text-sm leading-6 text-[#b6c4de]">Version 0.4.35 · Windows 10 / 11 · 64-bit · About 544 MB</p>
                        <p className="mt-4 text-base leading-7 text-[#d1daeb]">AI Focus Shield is the assistant and the blocker in one Windows app. It notices when you drift, suggests the next step, and can talk the task through by text or voice. It also closes the apps and sites you choose, including a Hyper Focus mode that leaves only the workspace this task needs.</p>
                        <a href="#install-desktop" className="mt-3 inline-block text-sm font-medium text-white underline underline-offset-4">Windows installation instructions</a>
                    </article>
                    <article className="rounded-3xl border border-gray-200 bg-white p-7 sm:p-8" aria-labelledby="extension-download-title">
                        <p className="text-sm font-medium text-[#4678d8]">Add website blocking in your browser</p>
                        <h2 id="extension-download-title" className="mt-3 text-2xl font-semibold">Chrome &amp; Edge extension</h2>
                        <p className="mt-4 text-base leading-7 text-gray-600">Extension files are included with the Windows app. Click Browser extension in FocusShield to enable website blocking in Chrome or Edge. A separate ZIP is also available below.</p>
                        <a href="/downloads/focusshield-extension.zip" download className="mt-7 inline-flex items-center justify-center rounded-full border border-gray-300 px-5 py-3 text-base font-semibold transition hover:bg-gray-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#5286f6]">Download browser extension</a>
                        <p className="mt-4 text-sm leading-6 text-gray-500">Version 0.2.8 · Included in the Windows installer · Optional ZIP</p>
                        <a href="#install-extension" className="mt-3 inline-block text-sm font-medium text-[#4678d8] underline underline-offset-4">Browser installation instructions</a>
                    </article>
                </section>

                <section className="mt-6 grid gap-4 md:grid-cols-3" aria-label="How FocusShield helps">
                    {[
                        ["A full AI assistant", "Reminders when you drift, a useful next step, and a text or voice conversation about the task. Sign in and it uses the tasks from your MySession Tasks Panel."],
                        ["A distraction blocker", "Choose the Windows apps, websites or exact URLs to close. Hyper Focus leaves only the workspace this one task needs."],
                        ["Ready when you are", "Choose “Install package for AI usage” in the app to get started (about 3.4 GB). Blocking, lists and schedules work alongside the assistant."],
                    ].map(([title, description]) => <article key={title} className="rounded-2xl border border-gray-200 bg-white p-6"><h2 className="text-base font-semibold">{title}</h2><p className="mt-3 text-base leading-7 text-gray-600">{description}</p></article>)}
                </section>

                <ProductPlansSection />
                <section id="install-desktop" className="mt-12 scroll-mt-6 rounded-3xl border border-gray-200 bg-white p-7 sm:p-8" aria-labelledby="install-desktop-title">
                    <p className="text-sm font-medium text-[#4678d8]">Start here</p>
                    <h2 id="install-desktop-title" className="mt-2 text-2xl font-semibold">Install the Windows app</h2>
                    <ol className="mt-6 list-decimal space-y-4 pl-6 text-base leading-7 text-gray-600 marker:font-semibold marker:text-[#4678d8]">
                        <li>Click <strong className="text-gray-900">Download AI Focus Shield for Windows</strong> and wait for the EXE to finish downloading.</li>
                        <li>Run <code className="break-all text-sm text-gray-900">FocusShield-Setup-0.4.35.exe</code> and follow the installer. If FocusShield is already open, finish your active sessions and close it before upgrading.</li>
                        <li>Open FocusShield from your desktop or Start menu. Choose the apps to block, set a duration, then start your session.</li>
                        <li>For website blocking, click Browser extension in FocusShield. The files are already included. Follow the one-time browser steps below and keep FocusShield running in the system tray.</li>
                        <li>Need to stop Locked Mode early? In the Windows app, use <strong className="text-gray-900">Cancel Locked Mode (use 1)</strong>. You start with one cancellation and earn one every 7 days; unused cancellations stack on this computer. The countdown shows how long remains until your next cancellation, together with the exact refill date and time.</li>
                        <li>To use AI Assistant, choose the AI Assistant tab at the top and click <strong className="text-gray-900">Install package for AI usage</strong>. Once the download finishes, enter your task and start the assistant. Expand Task context to add background or blockers. Use the microphone beside the message field for a voice conversation.</li>
                        <li>To bring in your MySession tasks, click <strong className="text-gray-900">Sign in to MySession</strong> at the top of the app. Use your email and password, or <strong className="text-gray-900">Sign in with browser</strong> if you use Google or Discord. Finish signing in on MySession, click <strong className="text-gray-900">Open FocusShield</strong>, and approve the browser prompt. If the app does not open, copy the one-time sign-in code and paste it under <strong className="text-gray-900">Browser did not open FocusShield?</strong> in the app. Open the My Tasks tab to see your Tasks Panel and task lists. Add or complete tasks, edit their text and visibility, change their order, or select Focus on this to work on one with AI Assistant.</li>
                    </ol>
                    <div className="mt-6 rounded-2xl bg-[#edf3ff] p-5 text-base leading-7 text-[#2a426e]"><strong>Future desktop updates</strong><p className="mt-1">When a new release is available, FocusShield shows “New version available”. Click “Click to update” to download it, then “Restart to install” after your active sessions finish.</p></div>
                </section>

                <section id="install-extension" className="mt-6 scroll-mt-6 rounded-3xl border border-gray-200 bg-white p-7 sm:p-8" aria-labelledby="install-extension-title">
                    <h2 id="install-extension-title" className="text-2xl font-semibold">Install the browser extension</h2>
                    <p className="mt-3 text-base leading-7 text-gray-600">The extension comes with the Windows installer. Enable it once in each Chrome or Edge profile. The browser requires this confirmation; installing the EXE alone does not activate website blocking.</p>
                    <ol className="mt-6 list-decimal space-y-4 pl-6 text-base leading-7 text-gray-600 marker:font-semibold marker:text-[#4678d8]">
                        <li>In FocusShield, click <strong className="text-gray-900">Browser extension</strong>, then <strong className="text-gray-900">Copy folder path</strong>. No extra download or extraction is needed.</li>
                        <li>Open <code className="break-all text-sm text-gray-900">chrome://extensions</code> in Chrome, or <code className="break-all text-sm text-gray-900">edge://extensions</code> in Edge.</li>
                        <li>Turn on <strong className="text-gray-900">Developer mode</strong>, then click <strong className="text-gray-900">Load unpacked</strong>.</li>
                        <li>Paste the copied path into the folder picker and select that folder. This folder directly contains <code className="text-sm text-gray-900">manifest.json</code>, <code className="text-sm text-gray-900">service_worker.js</code> and <code className="text-sm text-gray-900">popup.html</code>.</li>
                        <li>Make sure <strong className="text-gray-900">FocusShield by MySession</strong> is enabled. Open the desktop app and check that its browser-extension indicator is connected.</li>
                        <li>Start a short session with a distracting site selected, then open that site to check the blocking screen. Repeat installation in each browser profile you want to protect.</li>
                    </ol>
                    <div className="mt-6 rounded-2xl border border-gray-200 bg-gray-50 p-5 text-base leading-7 text-gray-600"><strong className="text-gray-900">If Chrome or Edge reports a missing manifest</strong><p className="mt-1">Use Copy folder path or Open extension folder in the app to find the folder containing manifest.json. Keep only one FocusShield extension per profile. After upgrading the app, click Reload on the browser’s Extensions page to load the bundled files. ZIP users can extract the optional download to a permanent folder and select the focusshield-extension folder instead.</p></div>
                </section>

                <footer className="py-8 text-sm leading-6 text-gray-500">FocusShield is a Windows app with a companion browser extension. Sign in with your MySession account to activate FocusShield or MySession Premium. Founding members get full FocusShield and AI Assistant access free.</footer>
            </div>
        </main>
    );
}
