import { WindowsSteps, ExtensionSteps } from "./FocusSetup";
import "./focusLanding.css";
import ProductPlansSection from "../components/ProductPlansSection";
import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { supabase } from "../lib/supabase";
import { useAuth } from "../context/AuthContext";

function moveUnderline(link: HTMLAnchorElement) {
    const menu = link.parentElement!;
    menu.style.setProperty("--line-left", link.offsetLeft + "px");
    menu.style.setProperty("--line-width", link.offsetWidth + "px");
}

const windowsDownload = "https://github.com/Lukasso7788/focus-shield-releases/releases/download/v0.4.35/FocusShield-Setup-0.4.35.exe?download=1";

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
                setHandoffMessage("Code copied — paste it in FocusShield.");
            } else {
                window.location.assign(`focusshield://connect?code=${encodeURIComponent(code)}`);
                setHandoffMessage("Confirm opening FocusShield in your browser.");
            }
        } catch { setHandoffMessage("Could not connect. Retry, or start sign-in again in the app."); }
        finally { setHandoffBusy(false); }
    };

    return (
        <main className="fs-site">
            <div className="fs-sky">
                <div className="fs-wrap">
                    <nav className="fs-nav" aria-label="FocusShield navigation">
                        <Link to="/" className="fs-brand"><span className="fs-mark" aria-hidden="true"/>FocusShield</Link>
                        <div className="fs-nav-links">
                            {[
                                ["features", "Features"],
                                ["plans", "Pricing"],
                                ["setup", "Installation"],
                            ].map(([id, label]) => (
                                <a key={id} href={`#${id}`}
                                    onPointerEnter={event => moveUnderline(event.currentTarget)}
                                    onFocus={event => moveUnderline(event.currentTarget)}>
                                    {label}
                                </a>
                            ))}
                        </div>
                        <Link to="/" className="fs-back">MySession <span className="fs-back-arrow" aria-hidden="true"/></Link>
                    </nav>
                {desktopConnectState !== "idle" && (
                    <section aria-label="FocusShield sign-in" className="mb-8 flex flex-wrap items-center gap-x-4 gap-y-3 rounded-2xl border border-[#BEEBC1] bg-[#F1FCF2] px-4 py-3 text-[#173D1A]">
                        {desktopConnectState === "connecting" && (
                            <strong className="text-sm">Connecting FocusShield…</strong>
                        )}
                        {desktopConnectState === "ready" && (
                            <>
                                <div className="flex min-w-[180px] flex-1 flex-wrap items-center gap-x-3 gap-y-1">
                                    <strong className="text-sm">Finish sign-in</strong>
                                    <span role="status" className="break-words text-xs opacity-75">{handoffMessage || user?.email || "MySession account"}</span>
                                </div>
                                <div className="ml-auto flex shrink-0 items-center gap-2">
                                    <button type="button" disabled={handoffBusy} onClick={() => void finishDesktopSignIn()} className="rounded-xl bg-[#5286f6] px-3 py-2 text-sm font-semibold text-white disabled:opacity-60">{handoffBusy ? "Preparing…" : "Open FocusShield"}</button>
                                    <button type="button" title="Copy one-time sign-in code" aria-label="Copy one-time sign-in code" disabled={handoffBusy} onClick={() => void finishDesktopSignIn(true)} className="rounded-xl border border-current px-3 py-2 text-sm font-semibold disabled:opacity-60">Copy code</button>
                                </div>
                            </>
                        )}
                        {desktopConnectState === "connected" && (
                            <><strong className="text-sm">FocusShield connected</strong><span className="text-xs opacity-75">You can close this tab.</span></>
                        )}
                        {desktopConnectState === "login-required" && (
                            <>
                                <strong className="text-sm">Connect FocusShield</strong>
                                <span className="text-xs opacity-75">Google, Discord, or email</span>
                                <Link to={`/login?redirect=${encodeURIComponent(desktopRedirect)}`} className="ml-auto inline-flex rounded-xl bg-[#5286f6] px-3 py-2 text-sm font-semibold text-white">Sign in</Link>
                            </>
                        )}
                        {desktopConnectState === "failed" && (
                            <><strong className="text-sm">Could not connect</strong><span className="text-xs opacity-75">Open FocusShield and start sign-in again.</span></>
                        )}
                    </section>
                )}
                    <header className="fs-hero">
                        <div className="fs-copy">
                            <h1>AI for deep <br/><em>focus.</em></h1>
                            <p>Your AI assistant spots when you lose focus and suggests which apps and websites to block so you can get back to your task.</p>
                            <WindowsDownload />
                            <div className="fs-meta">v0.4.35 &middot; Windows 10 / 11 &middot; 64-bit &middot; 544 MB</div>
                        </div>
                        <FocusDemo />
                    </header>
                </div>
            </div>
            <div className="fs-wrap">
                <section id="features" className="fs-features">
                    <div><span className="fs-mark" aria-hidden="true"/><h2>FocusShield</h2><p>Choose the apps, websites and individual URLs you want to block during a session.</p></div>
                    <div><span className="fs-mark fs-target" aria-hidden="true"/><h2>Hyper Focus</h2><p>Keep just the apps and sites you need for the task at hand.</p></div>
                    <div><span className="fs-mark fs-spark" aria-hidden="true"/><h2>AI Assistant</h2><p>Get a reminder when you drift. Talk through your next step by text or voice with your MySession tasks in view.</p></div>
                </section>
                <ProductPlansSection />
                <div id="setup" className="fs-setup">
                    <h2>Installation</h2>
                    <nav aria-label="Installation guides">
                        <a href="#install-desktop">Windows app</a>
                        <a href="#install-extension">Browser extension</a>
                    </nav>
                </div>
                <div className="fs-guides">
                <section id="install-desktop" className="fs-guide" aria-label="Windows installation">
                    <WindowsSteps installer="FocusShield-Setup-0.4.35.exe" href={windowsDownload} />
                    <details><summary>Locked Mode, AI Assistant and My Tasks</summary>
                    <ul className="mt-4 space-y-4 leading-7">                        <li>Need to stop Locked Mode early? In the Windows app, use <strong className="text-gray-900">Cancel Locked Mode (use 1)</strong>. You start with one cancellation and earn one every 7 days; unused cancellations stack on this computer. The countdown shows how long remains until your next cancellation, together with the exact refill date and time.</li>
                        <li>To use AI Assistant, choose the AI Assistant tab at the top and click <strong className="text-gray-900">Install package for AI usage</strong>. Once the download finishes, enter your task and start the assistant. Expand Task context to add background or blockers. Use the microphone beside the message field for a voice conversation.</li>
                        <li>To bring in your MySession tasks, click <strong className="text-gray-900">Sign in to MySession</strong> at the top of the app. Use your email and password, or <strong className="text-gray-900">Sign in with browser</strong> if you use Google or Discord. Finish signing in on MySession, click <strong className="text-gray-900">Open FocusShield</strong>, and approve the browser prompt. If the app does not open, copy the one-time sign-in code and paste it under <strong className="text-gray-900">Browser did not open FocusShield?</strong> in the app. Open the My Tasks tab to see your Tasks Panel and task lists. Add or complete tasks, edit their text and visibility, change their order, or select Focus on this to work on one with AI Assistant.</li>
                    </ul>
                    </details>
                    <details><summary>How to update FocusShield</summary><p className="mt-1">When a new release is available, FocusShield shows “New version available”. Click “Click to update” to download it, then “Restart to install” after your active sessions finish.</p></details>
                </section>

                <section id="install-extension" className="fs-guide" aria-label="Browser extension installation">
                    <ExtensionSteps />
                    <details><summary>How to check website blocking</summary><p>Keep FocusShield running in the system tray. Start a short session with a distracting site selected, then visit it to check the blocking screen. Repeat the setup for each browser profile you use.</p></details>
                    <details><summary>Missing manifest or using the optional ZIP?</summary><p className="mt-1">Use Copy folder path or Open extension folder in the app to find the folder containing manifest.json. Keep only one FocusShield extension per profile. After upgrading the app, click Reload on the browser’s Extensions page to load the bundled files. ZIP users can extract the optional download to a permanent folder and select the focusshield-extension folder instead.</p></details>
                </section>

                </div>
                <footer className="py-8 text-sm leading-6 text-gray-500">FocusShield is a Windows app with a companion browser extension. Sign in with your MySession account to activate FocusShield or MySession Premium. Founding members get full FocusShield and AI Assistant access free.<div className="mt-2">Icons from Flaticon · <a href="https://www.flaticon.com/free-icon/focus-target_12178145">Target</a> · <a href="https://www.flaticon.com/free-icon/sparkle_10966841">Sparkle</a></div></footer>
            </div>
        </main>
    );
}

const distractions = [
    { name: "Discord", domain: "discord.com" },
    { name: "Steam", domain: "steampowered.com" },
    { name: "YouTube", domain: "youtube.com" },
    { name: "Reddit", domain: "reddit.com" },
];

const durations = [15, 25, 45, 60];

function WindowsDownload() {
    const [phase, setPhase] = useState<"ready" | "pending" | "requested">("ready");
    useEffect(() => {
        if (phase === "ready") return;
        const timer = window.setTimeout(() => setPhase(phase === "pending" ? "requested" : "ready"),
            phase === "pending" ? 1250 : 2450);
        return () => window.clearTimeout(timer);
    }, [phase]);

    return <>
        <a className="fs-download" href={windowsDownload}
            onClick={event => {
                if (!event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey) setPhase("pending");
            }} data-phase={phase}>
            <span className="fs-cta-surface" aria-hidden="true"/>
            <span className="fs-cta-label">
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                    <path d="M12 3v17m-7-7 7 7 7-7" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"/>
                </svg>
                Download for Windows
            </span>
            <span className="fs-cta-dots" aria-hidden="true"><i/><i/><i/></span>
            <span className="fs-cta-receipt" aria-hidden="true">
                <svg width="21" height="21" viewBox="0 0 24 24" fill="none">
                    <path d="m4 12 5 5 11-11" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" pathLength="1"/>
                </svg>
                Download requested
            </span>
            {phase === "requested" && <span className="fs-cta-confetti" aria-hidden="true">
                {Array.from({length:22}, (_,i) => <i key={i} style={{
                    "--x": (i / 21 - .5) * 118 + "%",
                    "--peak": -(56 + (i * 43) % 76) + "px",
                    "--spin": (i % 2 ? -1 : 1) * (135 + i * 29) + "deg",
                    "--delay": (i * 17) % 125 + "ms",
                } as React.CSSProperties}/>)}
            </span>}
        </a>
        <span role="status" className="sr-only">{phase === "requested" ? "Download requested. Check your browser’s downloads." : ""}</span>
    </>;
}

function FocusDemo() {
    const [assistant, setAssistant] = useState(false);
    const [paused, setPaused] = useState(() => window.matchMedia("(prefers-reduced-motion: reduce)").matches);
    const [drift, setDrift] = useState(false);
    const [round, setRound] = useState(0);
    const [decision, setDecision] = useState("");
    const suggestion = distractions[[2, 0, 3, 1][round % 4]];

    const [blocked, setBlocked] = useState(["Discord", "YouTube", "Reddit"]);
    const [attempt, setAttempt] = useState("");
    const [minutes, setMinutes] = useState(25);
    const [remaining, setRemaining] = useState(1500);
    const [deadline, setDeadline] = useState(0);
    useEffect(() => {
        if (!deadline) return;
        const tick = () => {
            const seconds = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
            setRemaining(seconds);
            if (!seconds) setDeadline(0);
        };
        const timer = window.setInterval(tick, 250);
        return () => window.clearInterval(timer);
    }, [deadline]);

    const demoBody = useRef<HTMLDivElement>(null);
    useLayoutEffect(() => {
        const body = demoBody.current;
        const slide = body?.firstElementChild;
        if (!body || !slide) return;

        // Measure the unconstrained slide so actions and wrapped text can resize the carousel.
        const fitSlide = () => {
            body.style.height = `${slide.getBoundingClientRect().height}px`;
        };
        fitSlide();
        const observer = new ResizeObserver(fitSlide);
        observer.observe(slide);
        return () => observer.disconnect();
    }, [assistant]);

    function changeSlide() {
        if (assistant) setRound(previous => previous + 1);
        setDrift(false);
        setDecision("");
        setAssistant(!assistant);
    }

    useEffect(() => {
        if (paused || deadline) return;
        const timeout = window.setTimeout(changeSlide, assistant ? 12000 : 7500);
        return () => window.clearTimeout(timeout);
    }, [assistant, paused, deadline]);

    useEffect(() => {
        if (!assistant || paused || drift) return;
        const timeout = window.setTimeout(() => setDrift(true), 2600);
        return () => window.clearTimeout(timeout);
    }, [assistant, paused, drift]);

    return <section className="fs-demo" aria-label="Interactive demo" aria-roledescription="carousel">
        <div className="fs-demo-top">
            <strong>{assistant ? "AI Assistant" : deadline ? "Focus session" : "Choose distractions"}</strong>
            <small>Interactive demo</small>
        </div>
        <div ref={demoBody} className="fs-demo-body" onFocusCapture={() => setPaused(true)} onClickCapture={() => setPaused(true)}>
            {assistant ? <div key="assistant" className="fs-example fs-assistant">
                <div className="fs-task-progress">
                    <span>Write project brief</span><b>{decision ? "72%" : drift ? "68%" : "62%"}</b>
                    <progress aria-label="Task progress" value={decision ? 72 : drift ? 68 : 62} max={100}/>
                </div>
                {!drift ? <div className="fs-suggestion" role="status">
                    <i className="fs-mark fs-spark" aria-hidden="true"/>
                    <div><strong>Tracking focus</strong><p>12 minutes in your editor. You’re on track with the project brief.</p></div>
                </div> : <div className="fs-suggestion" role="status">
                    <img src={`/images/fs-${suggestion.domain}.png`} alt="" />
                    <div><strong>{decision ? "Back to your brief" : "Focus drift detected"}</strong>
                    <p>{decision || `You switched to ${suggestion.name} three times in five minutes. Block it until the session ends?`}</p></div>
                </div>}
                {!drift ? <button className="fs-primary" type="button" onClick={() => setDrift(true)}>Simulate a distraction</button>
                : decision ? <button type="button" className="fs-primary" onClick={() => {
                    setRound(round + 1);
                    setDecision("");
                }}>Try another distraction</button> : <div className="fs-options">
                    <button type="button" className="fs-primary" onClick={() => setDecision(`${suggestion.name} blocked in this demo. Next, draft the opening paragraph.`)}>Block {suggestion.name}</button>
                    <button type="button" onClick={() => setDecision(`${suggestion.name} stays available. Try writing the opening paragraph now.`)}>Keep open</button>
                </div>}
            </div> : <div key="shield" className="fs-example">
                {distractions.map(({ name, domain }) => {
                    const chosen = blocked.includes(name);
                    return <button className="fs-row" key={name} type="button"
                        aria-pressed={deadline ? undefined : chosen}
                        onClick={() => {
                            if (deadline) setAttempt(name);
                            else setBlocked(chosen ? blocked.filter(item => item !== name) : [...blocked, name]);
                        }}>
                        <img src={`/images/fs-${domain}.png`} alt="" />
                        <span>{name}</span>
                        {deadline ? <b>{chosen ? "Blocked" : "Allowed"}</b> : <i aria-hidden="true"/>}
                    </button>;
                })}
                {deadline ? <div className="fs-active">
                    <div className="fs-clock">
                        <svg viewBox="0 0 240 240" aria-hidden="true">
                            <circle cx="120" cy="120" r="112" fill="none" stroke="#34466a" strokeWidth="8"/>
                            <circle cx="120" cy="120" r="112" fill="none" stroke="#91c6ff" strokeWidth="8" strokeLinecap="round" pathLength="1" strokeDasharray="1" strokeDashoffset={1 - remaining / (minutes * 60)} transform="rotate(-90 120 120)"/>
                        </svg>
                        <span>{String(Math.floor(remaining/60)).padStart(2,"0")}:{String(remaining%60).padStart(2,"0")}</span>
                        <small>{blocked.length} blocked</small>
                    </div>
                    <p role="status">{attempt ? blocked.includes(attempt) ? `${attempt} is blocked until the timer ends.` : `${attempt} is available for this session.` : "Try opening an app or site on the list."}</p>
                    <button type="button" className="fs-primary" onClick={()=>setDeadline(0)}>End demo</button>
                </div> : <>
                    <div className="fs-durations" style={{ "--slot": durations.indexOf(minutes) } as React.CSSProperties}>{durations.map(value => <button key={value} type="button" aria-pressed={minutes===value} onClick={()=>setMinutes(value)}>{value} min</button>)}</div>
                    <button type="button" className="fs-primary" disabled={!blocked.length} onClick={()=>{
                        setAttempt("");
                        setRemaining(minutes * 60);
                        setDeadline(Date.now() + minutes * 60_000);
                    }}>Start focus</button>
                </>}
            </div>}
        </div>
        {!deadline && <div className="fs-slider">
            <button type="button" aria-label={paused ? "Play demo" : "Pause demo"}
                onClick={() => setPaused(!paused)}>
                <svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
                    <path d={paused ? "M4 2L14 8L4 14Z" : "M3 2h3v12H3zM10 2h3v12h-3z"}/>
                </svg>
            </button>
            {[false, true].map((isAssistant, index) => <button key={index} type="button"
                className="fs-slide-dot" aria-current={assistant === isAssistant ? "true" : undefined}
                aria-label={`Show slide ${index + 1}`}
                onClick={() => { if (assistant !== isAssistant) changeSlide(); }}/>)}
        </div>}
    </section>;
}
