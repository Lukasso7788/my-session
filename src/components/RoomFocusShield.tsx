import { useEffect, useState } from "react";
import { ChevronDown } from "lucide-react";
import catalog from "../lib/focusShieldCatalog.json";
import { Link } from "react-router-dom";

import { supabase } from "../lib/supabase";

type BlockList = { id: string; name: string; domains: string[]; urls: string[]; apps: string[] };

type RoomAction = { action: "status" | "start" | "stop" | "block" | "save-list" | "running-apps" | "installed-apps" | "open"; task?: string; listId?: string; items?: string[]; minutes?: number; custom?: string[]; name?: string; locked?: boolean; schedule?: { days: number[]; start: string; end: string; timeZone: string } };
type RoomResult = {
    ok: boolean;
    error?: string;
    focusShieldAllowed?: boolean;
    assistantAllowed?: boolean;
    assistantRunning?: boolean;
    lists?: BlockList[];
    apps?: string[];
    frequentApps?: { executable: string; name: string }[];
    minutes?: number;
};
type RoomBridge = { command: (input: RoomAction, token: string) => Promise<RoomResult> };

export function getRoomFocusShieldBridge(): RoomBridge | undefined {
    if (typeof window === "undefined") return undefined;
    return (window as Window & { mySessionFocusShield?: RoomBridge }).mySessionFocusShield;
}

const errors: Record<string, string> = {
    companion_unavailable: "MySession could not connect to FocusShield. Open FocusShield and try again.",
    companion_update_required: "This version of FocusShield does not support room controls. Update FocusShield to 0.4.33 or later.",
    connect_focusshield: "Connect FocusShield to your MySession account first.",
    account_mismatch: "Use the same MySession account in both desktop apps.",
    subscription_required: "This feature requires FocusShield access.",
    assistant_already_running: "An AI Assistant session is already running in FocusShield.",
    sign_in_required: "Sign in to MySession first.",
};

export default function RoomFocusShield(props: { tasks?: { id: string; text: string; completed: boolean }[]; theme?: "light" | "dark" }) {
    const [tab, setTab] = useState<"shield" | "assistant">("shield");
    if (props.tasks) return <RoomFocusShieldControls {...props} />;
    if (!getRoomFocusShieldBridge()) return null;
    return (
        <div className="flex min-h-0 flex-1 flex-col">
            <nav aria-label="FocusShield tools" className="flex shrink-0 gap-2 border-b border-current/15 px-4 py-2">
                <button type="button" aria-pressed={tab === "shield"} onClick={() => setTab("shield")} className="rounded-lg px-3 py-1.5 text-xs font-semibold aria-pressed:bg-[#305ABB] aria-pressed:text-white">FocusShield</button>
                <button type="button" aria-pressed={tab === "assistant"} onClick={() => setTab("assistant")} className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold aria-pressed:bg-[#305ABB] aria-pressed:text-white">
                    <span aria-hidden="true" className="h-3.5 w-3.5 bg-current [mask:url(/icons/room-ai-assistant.svg)_center/contain_no-repeat]" />
                    AI Assistant
                </button>
            </nav>
            <div className="min-h-0 flex-1 overflow-y-auto">
                <div hidden={tab !== "shield"}><RoomFocusShieldControls theme={props.theme} /></div>
                {tab === "assistant" && <RoomFocusShieldControls theme={props.theme} embeddedAssistant />}
            </div>
        </div>
    );
}

function RoomFocusShieldControls({ tasks, theme = "light", embeddedAssistant = false }: {
    embeddedAssistant?: boolean;
    theme?: "light" | "dark";
    tasks?: { id: string; text: string; completed: boolean }[];
}) {
    const [open, setOpen] = useState(false);
    const [status, setStatus] = useState<RoomResult | null>(null);
    const [selected, setSelected] = useState("");
    const [name, setName] = useState("");
    const [discoveredApps, setDiscoveredApps] = useState<string[] | null>(null);
    const [siteSearch, setSiteSearch] = useState("");
    const [apps, setApps] = useState("");
    const [sites, setSites] = useState("");
    const [repeatDays, setRepeatDays] = useState<number[]>([]);
    const [repeatStart, setRepeatStart] = useState("09:00");
    const [repeatEnd, setRepeatEnd] = useState("18:00");
    const [locked, setLocked] = useState(false);
    const [minutes, setMinutes] = useState(25);
    const [checked, setChecked] = useState<string[]>([]);
    const [busy, setBusy] = useState(false);
    const [message, setMessage] = useState("");
    const bridge = getRoomFocusShieldBridge();
    const [assistantTask, setAssistantTask] = useState("");
    const assistant = embeddedAssistant || tasks !== undefined;
    const title = assistant ? "AI Assistant" : "FocusShield";
    const choices = tasks?.filter((task) => !task.completed && task.text.trim()) ?? status?.lists ?? [];

    async function send(input: RoomAction) {
        setBusy(true);
        setMessage("");
        try {
            const { data } = await supabase.auth.getSession();
            const token = data.session?.access_token;
            if (!token) {
                setMessage(errors.sign_in_required);
                return;
            }
            const result = await bridge!.command(input, token);
            if (!result.ok) {
                setMessage(errors[result.error || ""] || "FocusShield could not start. Check its settings and try again.");
                return;
            }
            if (input.action === "running-apps" || input.action === "installed-apps") setDiscoveredApps(result.apps ?? []);
            if (input.action === "status") setStatus(result);
            if (input.action === "start" || input.action === "stop") {
                setStatus((previous) => ({ ...previous, ok: true, assistantRunning: input.action === "start" }));
            }
            if (input.action === "save-list") {
                setStatus(previous => ({ ...previous, ok: true, lists: result.lists }));
                setMessage("Block list saved.");
            }
            if (input.action === "block") setMessage("Block list started for " + (result.minutes ?? 25) + " minutes.");
        } catch {
            setMessage(errors.companion_unavailable);
        } finally {
            setBusy(false);
        }
    }

    useEffect(() => {
        if ((!assistant || embeddedAssistant) && bridge) void send({ action: "status" });
    }, [assistant, embeddedAssistant, bridge]);

    if (!bridge) return null;

    const selectedChoice = choices.find((choice) => choice.id === selected);
    const blockList = status?.lists?.find((list) => list.id === selected);
    const distractions = [
        ...(blockList?.domains ?? []).map((label) => ({ key: `domain:${label}`, label, kind: "Website" })),
        ...(blockList?.urls ?? []).map((label) => ({ key: `url:${label}`, label, kind: "Page" })),
        ...(blockList?.apps ?? []).map((label) => ({ key: `app:${label}`, label, kind: "App" })),
    ];
    const assistantTaskText = embeddedAssistant ? assistantTask.trim() : selectedChoice && "text" in selectedChoice ? selectedChoice.text : "";
    const active = assistant && status?.assistantRunning;
    const allowed = assistant ? status?.assistantAllowed : status?.focusShieldAllowed ?? (status?.assistantAllowed || Boolean(status?.lists?.length));
    const custom = [
        ...apps.split(/[,\n]/).map(item => item.trim()).filter(Boolean).map(item => "app:" + item),
        ...sites.split(/\n/).map(item => item.trim()).filter(Boolean)
            .map(item => (/^https?:\/\//i.test(item) ? "url:" : "domain:") + item),
    ];
    const selectedValues = new Set(custom);
    function toggleTargets(kind: "app" | "domain", values: string[]) {
        const set = kind === "app" ? setApps : setSites;
        const separator = kind === "app" ? /[,\n]/ : /\n/;
        set(current => {
            const next = new Set(current.split(separator).map(value => value.trim()).filter(Boolean));
            const remove = values.every(value => next.has(value));
            values.forEach(value => remove ? next.delete(value) : next.add(value));
            return [...next].join(kind === "app" ? ", " : "\n");
        });
    }
    const blockDraft = { listId: blockList?.id, items: checked, custom, name, minutes, locked };
    const hasTargets = checked.length > 0 || custom.length > 0;
    const canStart = allowed && Boolean(assistant || hasTargets);

    const light = theme === "light";
    const panelContent = (
        <div className="space-y-3" style={{ color: light ? "#20242B" : "#F4F5F6" }}>
                    {assistant && (
                        <p className="text-xs">AI Assistant runs locally. <Link to="/download-app" className="underline">Download MySession Desktop</Link>, then install the AI package in FocusShield.{" "}
                            <button type="button" disabled={busy} className="underline" onClick={() => void send({ action: "open" })}>Open FocusShield</button>
                        </p>
                    )}
                    {allowed && assistant && <p className="text-xs font-semibold">Monitor distractions for a task</p>}
                    {status?.ok && !allowed && !active && (
                        <div className="space-y-2 rounded-xl border border-current/15 p-3">
                            <p className="text-sm font-semibold">Unlock {title} with FocusShield</p>
                            <p className="text-xs">Activate a FocusShield subscription or start an eligible free trial.</p>
                            <Link to="/focus-shield#plans" className="inline-block rounded-full bg-[#2F2F2F] px-3 py-2 text-xs font-semibold text-white">View plans and free trial</Link>
                        </div>
                    )}
                    {allowed && embeddedAssistant && !active && (
                        <label className="block space-y-1 text-xs font-semibold">
                            What are you working on?
                            <input value={assistantTask} onChange={event => setAssistantTask(event.target.value)} maxLength={240}
                                className="block w-full rounded-lg border border-current/20 bg-transparent px-3 py-2 font-normal" />
                        </label>
                    )}
                    {allowed && !active && !embeddedAssistant && choices.length > 0 && (
                        <div className="relative">
                            <select aria-label={assistant ? "Task to focus on" : "Saved block list"} value={selected} onChange={(event) => { setSelected(event.target.value); setChecked([]); }}
                                className="w-full appearance-none truncate rounded-lg border border-black/15 py-1.5 pl-3 pr-9 text-xs" style={{backgroundColor: light ? "#FFFFFF" : "#292929", color: light ? "#20242B" : "#F4F5F6"}}>
                                <option value="">{assistant ? "Choose a task" : "Choose a saved block list"}</option>
                                {choices.map((choice) => <option key={choice.id} value={choice.id}>{"text" in choice ? choice.text : choice.name}</option>)}
                            </select>
                            <ChevronDown aria-hidden="true" className="pointer-events-none absolute right-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2" />
                        </div>
                    )}
                    {allowed && !assistant && (
                        <div className="space-y-3">
                            {["Block desktop apps", "Block websites"].map((section, index) => {
                                const entries = distractions.filter(({ kind }) => index === 0 ? kind === "App" : kind !== "App");
                                return (
                                    <fieldset key={section} className="rounded-xl border border-current/15 p-2">
                                        <legend className="px-2 text-xs font-semibold">{section}</legend>
                                        {index === 0 ? (
                                            <div className="space-y-2 p-2">
                                                <div className="flex flex-wrap gap-1.5">
                                                    {catalog.apps.map(preset => (
                                                        <button type="button" key={preset.title}
                                                            aria-pressed={preset.apps.every(app => selectedValues.has("app:" + app))}
                                                            className="rounded-full border border-current/20 px-2 py-1 text-xs aria-pressed:bg-[#305ABB] aria-pressed:text-white"
                                                            onClick={() => toggleTargets("app", preset.apps)}>{preset.title}</button>
                                                    ))}
                                                </div>
                                                <div className="flex flex-wrap gap-2 text-xs">
                                                    <button type="button" disabled={busy} className="underline" onClick={() => void send({action:"running-apps"})}>Running apps</button>
                                                    <button type="button" disabled={busy} className="underline" onClick={() => void send({action:"installed-apps"})}>Installed apps</button>
                                                </div>
                                                <div className="space-y-1.5">
                                                    <p className="text-xs font-semibold">Most used apps</p>
                                                    {status?.frequentApps?.length ? <div className="flex flex-wrap gap-1.5">
                                                        {status.frequentApps.map(app => <button type="button" key={app.executable}
                                                            title={app.executable} aria-pressed={selectedValues.has("app:" + app.executable)}
                                                            className="rounded-full border border-current/20 px-2 py-1 text-xs aria-pressed:bg-[#305ABB] aria-pressed:text-white"
                                                            onClick={() => toggleTargets("app", [app.executable])}>{app.name}</button>)}
                                                    </div> : <p className="text-xs">No app suggestions available yet.</p>}
                                                </div>
                                                {discoveredApps && <div className="max-h-28 overflow-y-auto">
                                                    {discoveredApps.length ? discoveredApps.map(app => <label key={app} className="flex items-center gap-2 py-1 text-xs">
                                                        <input type="checkbox" checked={selectedValues.has("app:" + app)} onChange={() => toggleTargets("app", [app])} />{app}
                                                    </label>) : <p className="text-xs">No apps found.</p>}
                                                </div>}
                                            </div>
                                        ) : (
                                            <div className="space-y-2 p-2">
                                                <input type="search" aria-label="Search websites or categories" value={siteSearch}
                                                    onChange={event => setSiteSearch(event.target.value)} placeholder="Search websites or categories"
                                                    className="w-full rounded-lg border border-current/15 bg-transparent px-2 py-1.5 text-xs" />
                                                {(["Categories", "Single sites"] as const).map((label, index) => {
                                                    const entries = catalog.sites.filter(item => item.kind === (index === 0 ? "category" : "site") &&
                                                        [item.label, ...item.domains].some(value => value.toLowerCase().includes(siteSearch.trim().toLowerCase())));
                                                    return label === "Categories" ? (
                                                        <div key={label} className="flex flex-wrap gap-1.5">
                                                            {entries.map(item => <WebsiteChoice key={item.label} item={item} selected={selectedValues} onToggle={toggleTargets} />)}
                                                        </div>
                                                    ) : (
                                                        <details key={label} open={siteSearch.trim() ? true : undefined}>
                                                            <summary className="cursor-pointer text-xs font-semibold">{label}</summary>
                                                            <div className="mt-2 flex max-h-32 flex-wrap gap-1.5 overflow-y-auto">
                                                                {entries.map(item => <WebsiteChoice key={item.label} item={item} selected={selectedValues} onToggle={toggleTargets} />)}
                                                            </div>
                                                        </details>
                                                    );
                                                })}
                                            </div>
                                        )}
                                        {entries.map(({ key, label, kind }) => (
                                            <label key={key} className="flex min-h-9 cursor-pointer items-center gap-2 rounded-lg px-2 text-sm hover:bg-black/5 dark:hover:bg-white/10">
                                                <input type="checkbox" checked={checked.includes(key)} className="accent-[#5286F6]"
                                                    onChange={(event) => {
                                                        const enabled = event.currentTarget.checked;
                                                        setChecked((current) => enabled ? [...current, key] : current.filter((item) => item !== key));
                                                    }} />
                                                <span className="min-w-0 flex-1 truncate" title={label}>{label}</span>
                                                <span className="text-xs">{kind}</span>
                                            </label>
                                        ))}
                                        {!entries.length && <p className="px-2 text-xs">{blockList ? "No entries in this list." : "Saved list entries appear here."}</p>}
                                    </fieldset>
                                );
                            })}
                            <label className="block space-y-1 text-xs font-semibold">
                                Custom executables
                                <input value={apps} onChange={event => setApps(event.target.value)} placeholder="example.exe, another-app.exe"
                                    className="w-full rounded-lg border border-current/15 bg-transparent px-2 py-2 font-normal" />
                            </label>
                            <label className="block space-y-1 text-xs font-semibold">
                                Custom domains or URLs
                                <textarea value={sites} onChange={event => setSites(event.target.value)} placeholder="One domain or URL per line"
                                    className="w-full rounded-lg border border-current/15 bg-transparent px-2 py-2 font-normal" />
                            </label>
                            <div className="flex gap-2">
                                <input aria-label="Session or list name" value={name} onChange={event => setName(event.target.value)}
                                    placeholder="Session or list name" maxLength={48} className="min-w-0 flex-1 rounded-lg border border-current/15 bg-transparent px-2 text-xs" />
                                <button type="button" disabled={busy || !name.trim() || !hasTargets}
                                    className="rounded-lg border border-current/15 px-2 py-2 text-xs disabled:opacity-50"
                                    onClick={() => void send({
                                        ...blockDraft, action: "save-list",
                                        schedule: repeatDays.length ? {
                                            days: repeatDays, start: repeatStart, end: repeatEnd,
                                            timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
                                        } : undefined,
                                    })}>Save new list</button>
                            </div>
                            <fieldset className="flex flex-wrap gap-1.5">
                                <legend className="mb-2 text-xs font-semibold">Duration</legend>
                                {[25, 50, 120, 240, 480].map((preset) => (
                                    <button type="button" key={preset} aria-pressed={minutes === preset}
                                        className="rounded-lg border border-current/15 px-2.5 py-2 text-xs aria-pressed:bg-[#305ABB] aria-pressed:text-white"
                                        onClick={() => setMinutes(preset)}>{preset < 60 ? preset + "m" : preset / 60 + "h"}</button>
                                ))}
                                <label className="inline-flex items-center gap-1 text-xs"><input aria-label="Duration in minutes" type="number" min={1} max={1440}
                                    value={minutes || ""} onChange={event => setMinutes(Number(event.target.value))}
                                    className="w-16 rounded-lg border border-current/15 bg-transparent px-1 py-1" /> min</label>
                            </fieldset>
                            <details className="rounded-lg border border-current/15 px-3 py-2 text-xs">
                                <summary className="cursor-pointer font-semibold">Repeat on a schedule</summary>
                                <div className="mt-2 flex flex-wrap gap-1">
                                    {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((day, index) => (
                                        <button type="button" key={day} aria-pressed={repeatDays.includes(index)}
                                            className="rounded-md border border-current/15 px-1.5 py-1 aria-pressed:bg-[#305ABB] aria-pressed:text-white"
                                            onClick={() => setRepeatDays(days => days.includes(index) ? days.filter(value => value !== index) : [...days, index])}>{day}</button>
                                    ))}
                                </div>
                                <div className="mt-2 flex gap-2">
                                    <input aria-label="Repeat start" type="time" value={repeatStart} onChange={event => setRepeatStart(event.target.value)} />
                                    <input aria-label="Repeat end" type="time" value={repeatEnd} onChange={event => setRepeatEnd(event.target.value)} />
                                </div>
                                <p className="mt-1">Applies when you save a new list.</p>
                            </details>
                            <label className="flex cursor-pointer items-center justify-between rounded-lg border border-current/15 px-3 py-2 text-xs font-semibold">
                                Locked mode
                                <span className="relative inline-flex">
                                    <input type="checkbox" role="switch" checked={locked} onChange={event => setLocked(event.target.checked)} className="peer sr-only" />
                                    <span aria-hidden="true" className="h-5 w-9 rounded-full bg-gray-400 transition-colors peer-checked:bg-[#5286F6] peer-focus-visible:ring-2 peer-focus-visible:ring-[#5286F6] before:absolute before:left-0.5 before:top-0.5 before:h-4 before:w-4 before:rounded-full before:bg-white before:transition-transform peer-checked:before:translate-x-4" />
                                </span>
                            </label>
                        </div>
                    )}
                    {(active || canStart) && (
                        <button type="button" disabled={busy || (!active && (assistant ? !assistantTaskText : minutes < 1 || minutes > 1440 || !Number.isInteger(minutes)))}
                            className="w-full rounded-full bg-[#2F2F2F] px-3 py-2 text-xs font-semibold text-white disabled:opacity-50"
                            onClick={() => {
                                if (active) void send({ action: "stop" });
                                else if (assistant && assistantTaskText) void send({ action: "start", task: assistantTaskText });
                                else if (!assistant) void send({ ...blockDraft, action: "block" });
                            }}>
                            {active ? "Stop AI Assistant" : assistant ? "Start AI Assistant · 25 min" : "Start FocusShield"}
                        </button>
                    )}
                    {busy && <p role="status" className="text-xs">Connecting to FocusShield…</p>}
                    {message && <p role="status" className="text-xs">{message}</p>}
        </div>
    );

    if (!assistant || embeddedAssistant) return <div className="min-h-0 flex-1 overflow-y-auto p-4">{panelContent}</div>;

    return (
        <div className="relative min-w-0 shrink-0">
            <button type="button" className="grid h-9 w-9 place-items-center rounded-2xl border border-current/15 hover:bg-current/5 focus-visible:ring-2 focus-visible:ring-[#5286F6]"
                aria-label={title} aria-expanded={open} title={title}
                onClick={() => {
                    setOpen(!open);
                    if (!open && !busy) void send({ action: "status" });
                }}>
                <span aria-hidden="true" className="h-4 w-4 shrink-0 bg-current [mask:url(/icons/room-ai-assistant.svg)_center/contain_no-repeat]" />
            </button>
            {open && (
                <div className="absolute right-0 top-full z-30 mt-1 w-[min(15rem,70vw)] rounded-xl p-3 ring-1 ring-black/10" style={{backgroundColor: light ? "#FFFFFF" : "#232323"}}>
                    {panelContent}
                </div>
            )}
        </div>
    );
}


function WebsiteChoice({ item, selected, onToggle }: {
    item: { label: string; domains: string[] };
    selected: Set<string>;
    onToggle: (kind: "domain", domains: string[]) => void;
}) {
    return (
        <button type="button" aria-pressed={item.domains.every(domain => selected.has("domain:" + domain))}
            className="rounded-full border border-current/20 px-2 py-1 text-xs aria-pressed:bg-[#305ABB] aria-pressed:text-white"
            onClick={() => onToggle("domain", item.domains)}>{item.label}</button>
    );
}
