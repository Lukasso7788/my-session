import { ChevronUp } from "lucide-react";
import LiveKitPiPPortal from "./src/pages/livekit/LiveKitPiPPortal";
import "./src/hostGuide/demoClient";

import "./controls-room-preview.css";

import "./src/pages/livekit/roomSidePanelTheme.css";
import ChatPanel from "./src/components/ChatPanel";
import ParticipantsPanel from "./src/pages/livekit/ParticipantsPanelLiveKit";
import MusicPanel from "./src/pages/livekit/RoomSoundscapePanel";
import SettingsPanel from "./src/pages/livekit/RoomSettingsModalLiveKit";
import { initialsOf } from "./src/lib/defaultAvatar";
import { useRoomSnowfall } from "./src/hooks/useRoomSnowfall";
import "./src/index.css";import "./src/pages/livekit/room-chrome-motion.css";import {createRoot} from "react-dom/client";import {MemoryRouter} from "react-router-dom";import {AuthProvider} from "./src/context/AuthContext";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { GUIDE_ME, GUIDE_PEOPLE, GUIDE_SESSION_ID, type GuidePerson } from "./src/hostGuide/people";
import { demoTables } from "./src/hostGuide/demoClient";
import type { GuideVisitor } from "./src/hostGuide/visitor";
import { STATUS_GUIDE, STATUS_RULE, StatusBadge } from "./src/hostGuide/statuses";
import RoomTopBar from "./src/components/RoomTopBar";
import TasksPanel from "./src/components/TasksPanel";
import { VideoTile } from "./src/pages/livekit/VideoTileLiveKit";
import { LiveKitBottomBar } from "./src/pages/livekit/LiveKitBottomBar";
import { roomBottomControlPalette } from "./src/pages/livekit/LiveKitUI";
import { GridLayoutSizing, MobileStackLayoutSizing, resolveMobileGalleryMode, type VideoTileLayoutPreset } from "./src/pages/livekit/sizing";
import { HOST_SESSION_URL } from "./src/lib/hostGuideLinks";

// The /host-guide page (entry: src/hostGuide/main.tsx): a compact, visual
// guide whose walkthrough plays a session in the real room UI (the room's own
// top bar, video tiles, task panel and bottom bar) with fixture data from the
// in-memory demo client. The signed-in visitor plays the host.
// Page styles live in the CSS string below.

type FormatId = "silent" | "bookends" | "verbal";
type Voice = "talk" | "chat" | "quiet";

const C = { welcome: "#80DF86", intentions: "#ADD3FF", focus: "#5286F6", checkin: "#ADD3FF", recap: "#A78BFA", ink: "#2F2F2F" };

const FORMATS: Record<FormatId, { name: string; short: string; best: string; start: Voice; checkins: Voice; end: Voice }> = {
  verbal: { name: "Fully verbal", short: "Talk at start, every check-in and end.", best: "Regular groups, buddies", start: "talk", checkins: "talk", end: "talk" },
  bookends: { name: "Verbal start & end", short: "Talk at start and end. Quiet breaks.", best: "Most sessions", start: "talk", checkins: "chat", end: "talk" },
  silent: { name: "Silent", short: "No talking. Chat only.", best: "Deep work, shy groups, first-time hosts", start: "chat", checkins: "quiet", end: "chat" },
};

const VOICE_LABEL: Record<Voice, string> = { talk: "Talk", chat: "Chat", quiet: "Quiet" };
const VOICE_ICON: Record<Voice, string> = { talk: "🎙", chat: "💬", quiet: "🤫" };

type RoomStage = { name: string; duration: number; color: string; type: string };

function stagesFor(format: FormatId): RoomStage[] {
  if (format === "silent") {
    return [
      { name: "Focus", duration: 50, color: C.focus, type: "focus" },
      { name: "Break", duration: 10, color: C.checkin, type: "break" },
      { name: "Focus", duration: 50, color: C.focus, type: "focus" },
    ];
  }
  return [
    { name: "Welcome", duration: 3, color: C.welcome, type: "intro" },
    { name: "Intentions", duration: 5, color: C.intentions, type: "intentions" },
    { name: "Focus", duration: 50, color: C.focus, type: "focus" },
    { name: format === "verbal" ? "Check-in & break" : "Break", duration: 10, color: C.checkin, type: "break" },
    { name: "Focus", duration: 50, color: C.focus, type: "focus" },
    { name: "Recap", duration: 5, color: C.recap, type: "outro" },
  ];
}

type Host = { name: string; avatar?: string };

// The visitor plays the host: their first name and photo on the host tile.
function peopleWithHost(host: Host): GuidePerson[] {
  return GUIDE_PEOPLE.map((p, i) => (i === 0 ? { ...p, name: host.name, avatar: host.avatar || '' } : p));
}

type Scene = {
  key: string;
  label: string;
  color: string;
  caption: string;
  /** Index into stagesFor(format); -1 = before the session starts. */
  stage: number;
  minutesIn: number;
  speaking?: number[];
  says?: string; // what the speaker says, shown under the room
  /** People whose task appears in the task panel during this scene. */
  adds?: number[];
  done?: boolean;
};

function scenesFor(format: FormatId): Scene[] {
  const f = FORMATS[format];
  const silent = format === "silent";
  const s = (name: string) => stagesFor(format).findIndex((st) => st.name === name);
  const focus1 = s("Focus");
  const brk = silent ? 1 : 3;
  const lastFocus = silent ? 2 : 4;

  const scenes: Scene[] = [];
  // Spoken parts go host question -> answer, addressing people by name; each
  // person's task lands in the task panel right after they say it.
  if (f.start === "talk") {
    scenes.push({ key: "open", label: "Before", color: "#BDBDBD", stage: -1, minutesIn: 0, adds: [3], caption: "Open the room 5 minutes early. People can add their task before the start." });
    scenes.push({ key: "welcome", label: "Welcome", color: C.welcome, stage: 0, minutesIn: 1, speaking: [0], says: "Hi Maya, hi Jo, hi Alex! Welcome, everyone. Goals first, then 50 minutes of focus with mics off, a break, another 50, and a recap.", caption: "Greet people by name and say the plan in one breath." });
    scenes.push({ key: "intentions-you", label: "Intentions", color: C.intentions, stage: 1, minutesIn: 1, speaking: [0], adds: [0], says: "I'll go first: finishing the onboarding email. Maya, how about you?", caption: "You go first, so everyone hears how short an answer is. Then pass it on by name." });
    scenes.push({ key: "intentions-maya", label: "Intentions", color: C.intentions, stage: 1, minutesIn: 2, speaking: [1], adds: [1], says: "Drafting the Q4 roadmap intro.", caption: "One sentence each. Their task shows up in the task panel." });
    scenes.push({ key: "intentions-ask-alex", label: "Intentions", color: C.intentions, stage: 1, minutesIn: 3, speaking: [0], says: "Nice. Alex, how about you?", caption: "Keep passing it on by name." });
    scenes.push({ key: "intentions-alex", label: "Intentions", color: C.intentions, stage: 1, minutesIn: 4, speaking: [2], adds: [2], says: "Outlining the body doubling guide.", caption: "Jo shows \"Skip me\", so you skip him without a word. That's the round." });
    scenes.push({ key: "music", label: "Music", color: C.focus, stage: 1, minutesIn: 5, speaking: [0], says: MUSIC_LINE, caption: "Playing music? Say how to mute it before you press play. Mute sits next to Music, bottom right." });
  } else {
    scenes.push({ key: "open", label: "Before", color: "#BDBDBD", stage: -1, minutesIn: 0, caption: "Open the room 5 minutes early. Nobody will talk today." });
    scenes.push({ key: "welcome", label: "Start", color: C.welcome, stage: focus1, minutesIn: 0, adds: [0], caption: "Start on time. Add your own task first: it shows the room what you're doing." });
    scenes.push({ key: "goals", label: "Tasks", color: C.intentions, stage: focus1, minutesIn: 1, adds: [1, 2, 3], caption: "Everyone adds their task in silence. They appear in the task panel and on the tiles." });
    scenes.push({ key: "music", label: "Music", color: C.focus, stage: focus1, minutesIn: 2, caption: "Playing music? Post in chat first that Mute, next to Music in the bottom right, turns it off for them." });
  }
  scenes.push({ key: "focus", label: "Focus", color: C.focus, stage: focus1, minutesIn: 12, caption: "Mics off, cameras on. Protect the quiet; mute a stray mic from its tile." });
  if (f.checkins === "talk") {
    scenes.push({ key: "checkin-ask-alex", label: "Check-in", color: C.checkin, stage: brk, minutesIn: 0, speaking: [0], says: "Quick check-in before the break. Alex, how did that block go?", caption: "Quick round by name: how did it go, anything blocking?" });
    scenes.push({ key: "checkin-alex", label: "Check-in", color: C.checkin, stage: brk, minutesIn: 1, speaking: [2], says: "Halfway there, stuck on the second section.", caption: "About 20 seconds each." });
    scenes.push({ key: "checkin-ask-maya", label: "Check-in", color: C.checkin, stage: brk, minutesIn: 1, speaking: [0], says: "Maya, how about you?", caption: "Keep it moving, then call a real break." });
    scenes.push({ key: "checkin-maya", label: "Check-in", color: C.checkin, stage: brk, minutesIn: 2, speaking: [1], says: "Pretty good, the intro is almost done.", caption: "Then everyone mutes and takes the break." });
  } else {
    scenes.push({ key: "break", label: "Break", color: C.checkin, stage: brk, minutesIn: 1, caption: "A quiet break. Stretch, water, step away. No spoken round." });
  }
  if (f.end === "talk") {
    scenes.push({ key: "recap-ask-maya", label: "Recap", color: C.recap, stage: s("Recap"), minutesIn: 1, speaking: [0], says: "Let's wrap up. Maya, how did it go? What did you get done?", done: true, caption: "Go around once more: what got done, what's next." });
    scenes.push({ key: "recap-maya", label: "Recap", color: C.recap, stage: s("Recap"), minutesIn: 2, speaking: [1], says: "I finished the intro draft! Next step is getting feedback.", done: true, caption: "Celebrate progress, not perfection." });
    scenes.push({ key: "recap-bye", label: "Recap", color: C.recap, stage: s("Recap"), minutesIn: 4, speaking: [0], says: "Love it. Thanks, everyone, great session. See you tomorrow!", done: true, caption: "Thank people and invite them to the next session." });
  } else {
    scenes.push({ key: "end", label: "End", color: C.recap, stage: lastFocus, minutesIn: 49, done: true, caption: "Tasks get ticked off. Thank everyone and point to the next session." });
  }
  return scenes;
}

// Also in host-guide-tts.mjs (recorded) and the "Music in the room" copy line.
const MUSIC_LINE = "I'm putting on some music. If it bothers you or you don't need it, use the Mute button next to Music in the bottom right corner. You can turn it back on there too.";

const SCENE_MS = 4500;
const TASK_REVEAL_MS = 1500; // without sound, a spoken task appears this long into the scene
const TASK_STAGGER_MS = 900; // silent tasks appear one after another
const ROOM_W = 1280;
const ROOM_H = 720;
const noop = () => {};

const taskId = (i: number) => `0000000${i}-6a1d-4c2b-9e3f-00000000000${i}`;

// Feeds the room's task panel: Anna's own tasks and the team's published tasks,
// then asks the panel to reload, as a real task change in the room would.
function setTasks(visible: number[], done: boolean) {
  const now = Date.now();
  const tables = demoTables;
  tables.panel_intentions = visible.includes(0)
    ? [{
      id: taskId(0), user_id: GUIDE_ME, text: GUIDE_PEOPLE[0].task, focus_plan_item_id: null, completed: done,
      created_at: new Date(now - 60_000).toISOString(), updated_at: new Date(now - 60_000).toISOString(), visibility: "public", sort_order: 0,
    }]
    : [];
  tables.intentions = visible.filter((i) => i !== 0).map((i, order) => ({
    id: taskId(i), text: GUIDE_PEOPLE[i].task, user_id: GUIDE_PEOPLE[i].id, session_id: GUIDE_SESSION_ID,
    created_at: new Date(now - (10 - order) * 60_000).toISOString(), completed: done,
    profiles: { full_name: GUIDE_PEOPLE[i].name, avatar_url: GUIDE_PEOPLE[i].avatar },
  }));
  window.dispatchEvent(new CustomEvent("mysession:tasks-synced", { detail: { sessionId: GUIDE_SESSION_ID } }));
}

function RoomScene({ format, scene, visible, people, musicOn }: { format: FormatId; scene: Scene; visible: number[]; people: GuidePerson[]; musicOn: boolean }) {
  const previewParams = new URLSearchParams(window.location.search);
  const [appearance, setAppearance] = useState<"winter" | "light" | "dark">(
    previewParams.get("theme") === "winter" ? "winter" : previewParams.get("theme") === "light" ? "light" : "dark"
  ); const theme=appearance==="light"?"light":"dark"; const [panel, setPanel] = useState<"tasks" | "chat" | "participants" | "music" | null>(previewParams.get("panel") === "chat" ? "chat" : previewParams.get("panel") === "tasks" || innerWidth >= 1024 ? "tasks" : null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [mic, setMic] = useState(false);
  const [share, setShare] = useState(previewParams.get("share") === "on");
  const [shareBlur, setShareBlur] = useState(1);
  const [shareMenu, setShareMenu] = useState(false);
  const [screenPreview, setScreenPreview] = useState<MediaStream | null>(null);
  const [screenPreviewError, setScreenPreviewError] = useState("");
  useEffect(() => () => { screenPreview?.getTracks().forEach(track=>track.stop()); }, [screenPreview]);
  const choosePreviewScreen = async () => {
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({video:true,audio:false});
      stream.getVideoTracks()[0].addEventListener("ended",()=>setScreenPreview(current=>current===stream?null:current),{once:true});
      setScreenPreview(stream);
      setScreenPreviewError("");
      setShare(true);
    } catch (error) { setScreenPreviewError(error instanceof Error ? error.message : "Screen selection cancelled."); }
  };
  const [cam, setCam] = useState(previewParams.get("camera") === "on");
  const [voice, setVoice] = useState(false);
  const [status, setStatus] = useState<string|null>("skip");

  const [snowfallEnabled, setSnowfallEnabled] = useRoomSnowfall();
  const [search, setSearch] = useState("");
  const [musicMode, setMusicMode] = useState<"room" | "personal">("room");
  const [volume, setVolume] = useState(50);
  const [width, setWidth] = useState(innerWidth);
  const [layout, setLayout] = useState<VideoTileLayoutPreset>("auto");
  const Gallery = width < 1024 ? MobileStackLayoutSizing : GridLayoutSizing;
  const overlay = width < 1024;
  const panelWidth = width < 1100 ? 320 : width < 1280 ? 340 : width < 1440 ? 360 : width < 1680 ? 390 : 420;
  useEffect(() => {
    const resize = () => setWidth(innerWidth);
    window.addEventListener("resize", resize);
    return () => window.removeEventListener("resize", resize);
  }, []);
  const tasks = panel !== null && !overlay;
  const closePanel = () => setPanel(null);
  const togglePanel = (next: typeof panel) => setPanel(current => current === next ? null : next);
  const stages = useMemo(() => stagesFor(format), [format]);
  const current = scene.stage >= 0 ? stages[scene.stage] : stages[0];
  const offset = stages.slice(0, Math.max(0, scene.stage)).reduce((sum, st) => sum + st.duration, 0);
  const start = scene.stage < 0
    ? new Date(Date.now() + 5 * 60_000).toISOString()
    : new Date(Date.now() - (offset + scene.minutesIn) * 60_000).toISOString();
  const left = scene.stage < 0 ? 5 : Math.max(0, current.duration - scene.minutesIn);
  // The room feeds the same countdown to the top bar and the task panel timer.
  const remaining = scene.stage < 0 ? `Starts in ${left}:00` : `${String(left).padStart(2, "0")}:00`;
  const visibleKey = visible.join(",");
  const done = !!scene.done;

  useEffect(() => {
    setTasks(visible, done);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visibleKey, done]);

  // The video stage's layout size (offset sizes ignore the guide's scale transform).
  const stageRef = useRef<HTMLDivElement | null>(null);
  const [stageSize, setStageSize] = useState({ width: 0, height: 0 });
  useLayoutEffect(() => {
    const node = stageRef.current;
    if (!node) return;
    const update = () => setStageSize({ width: node.offsetWidth, height: node.offsetHeight });
    update();
    const observer = new ResizeObserver(update);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  const panelView = panel && (
            <div className={overlay ? "ms-room-side ms-room-side-overlay" : "ms-room-side min-h-0 h-full overflow-hidden"}>
              <div className={`ms-room-side-panel rounded-2xl border overflow-hidden h-full flex flex-col ${theme === "light" ? "border-[#D8D0D0] bg-[#F3F1F1] text-[#1F1F1F]" : "border-[#343434] bg-[#1B1B1B] text-white"}`} data-panel-theme={theme}>
                {(panel === "tasks" || panel === "chat") && (
                  <div className={`flex min-h-[44px] items-center justify-between border-b px-3 py-1.5 ${theme === "light" ? "border-[#D8D0D0] bg-[#F3F1F1]" : "border-[#343434] bg-[#232323]"}`}>
                    <strong className="text-xs">{panel === "tasks" ? "Tasks" : "Chat"}</strong>
                    <button type="button" className={`h-8 w-8 rounded-[10px] ${panel === "chat" ? "bg-[#E6E6E6] hover:bg-[#DCDCDC] text-black/60" : theme === "light" ? "bg-black/5" : "bg-[#303030]"}`} onClick={closePanel} title={panel === "chat" ? "Close chat" : "Close"} aria-label="Close panel">×</button>
                  </div>
                )}
                {panel === "tasks" && (
                  <div data-side-panel-section="tasks" className="ms-tasks-panel-scrollbars flex-1 min-h-0 overflow-y-auto p-3" data-theme={theme}>
                    <TasksPanel sessionId={GUIDE_SESSION_ID} currentUserId={GUIDE_ME} theme={theme} timerText={remaining} />
                  </div>
                )}
                {panel === "chat" && (
                  <div data-side-panel-section="chat" className="ms-chat-panel-scrollbars flex-1 min-h-0">
                    <ChatPanel winterReactions={appearance === "winter"} sessionId={GUIDE_SESSION_ID} currentUserId={GUIDE_ME} theme={theme} showHeader={false} onClose={closePanel} />
                  </div>
                )}
                {panel === "participants" && (
                  <ParticipantsPanel theme={theme} isLight={theme === "light"} participantsCount={people.length}
                    participants={people.filter(person => person.name.toLowerCase().includes(search.toLowerCase())).map(person => ({ id: person.id, label: person.name }))}
                    search={search} onSearchChange={setSearch} onClose={closePanel} onEditName={noop}
                    renderParticipantRow={person => (
                      <div key={person.id} className={`flex items-center gap-2 rounded-xl border p-2 text-sm ${theme === "light" ? "border-[#D8D0D0] bg-[#F7F5F5]" : "border-[#343434] bg-[#242424]"}`}>
                        <span className="room-avatar-initials ms-participant-avatar grid h-8 w-8 place-items-center rounded-full">{initialsOf(person.label)}</span>
                        {person.label}
                      </div>
                    )}
                  />
                )}
                {panel === "music" && (
                  <MusicPanel theme={theme} listeningMode={musicMode} onListeningModeChange={setMusicMode}
                    activeId={null} playing={false} currentTime={0} duration={0} volume={volume} personalMuted={false}
                    canControl canUpload={false} canShareTabMusic={false} sharingTabMusic={false} tabMusicShareBusy={false}
                    tabMusicShareError={null} onShareTabMusic={noop} onStopTabMusicShare={noop} customTrackLabel={null}
                    busy={false} uploading={false} error={null} onSelect={noop} onSeek={noop}
                    onVolumeChange={setVolume} onToggleMute={noop} onUpload={noop} onStop={noop} onClose={closePanel} />
                )}
              </div>
            </div>
          );
  // Mirrors RoomPageLiveKit: top bar, then the video stage and the side panel
  // (grid gap-3, 360px panel at 1280px), tiles laid out by GridLayoutSizing.
  const pipChatTheme = appearance === "winter" ? "dark" : "light";
  if(previewParams.has("pip")) return <LiveKitPiPPortal
    theme={theme} winter={appearance==="winter"} isLight={theme==="light"}
    sessionTitle="50/10 Deep Work" participantsCount={4} remainingTime="38:00" pipMode="chat"
    pipGalleryTiles={[]} pipGalleryColumns={1} renderTile={()=>null} micOn={false} camOn={false}
    screenShareOn={false} onToggleMic={noop} onToggleCam={noop} onToggleScreenShare={noop}
    onSendReaction={()=>true} onSetPipMode={noop} chatPanel={<div
      className={`h-full min-h-0 w-full overflow-hidden ${pipChatTheme === "light" ? "bg-[#F3F1F1] text-[#1F1F1F]" : "dark"}`}
      data-theme={pipChatTheme}
      data-side-panel-section="chat"
      style={{ colorScheme: pipChatTheme }}
    >
<ChatPanel winterReactions={appearance === "winter"} sessionId={GUIDE_SESSION_ID} currentUserId={GUIDE_ME} theme={pipChatTheme} showHeader={false} onClose={closePanel} /></div>} />;
  return (
    <div className={`winter-fixtures ms-room-page relative h-full w-full overflow-hidden ${theme==="light"?"bg-[#F3F1F1] text-[#1F1F1F]":"bg-[#1B1B1B] text-white"} ${scene.key === "music" ? "hg-music-scene" : ""}`} data-room-appearance={appearance} data-room-snowfall={snowfallEnabled ? undefined : "off"} data-room-chrome="in">
      <div {...(overlay && panel ? { inert: "" } : {})} className="relative isolate h-full w-full px-2 sm:px-3 pt-2 pb-[calc(68px+env(safe-area-inset-bottom))] sm:pb-[calc(72px+env(safe-area-inset-bottom))] flex flex-col gap-2 min-h-0">
        <RoomTopBar appearance={appearance} onAppearanceChange={setAppearance}
          theme={theme}
          sessionTitle="50/10 Deep Work"
          participantsCount={people.length}
          maxParticipants={12}
          isSilentRoom={false}
          stages={stages}
          stagebarStartTime={start}
          remainingTime={remaining}
          currentStage={current}
          hostProfile={{ id: people[0].id, full_name: people[0].name, avatar_url: people[0].avatar || null }}
          isInfiniteRoom={false}
          canEditTimeline
          onEditTimeline={noop}
          onOpenHostProfile={noop}
          onToggleTheme={noop}
        />
        <div className="relative isolate z-0 grid grid-rows-1 gap-2 sm:gap-3 flex-1 min-h-0 h-full" style={{ gridTemplateColumns: !tasks?"1fr":`minmax(0, 1fr) ${panelWidth}px` }}>
          <div ref={stageRef} className={`ms-video-stage relative rounded-2xl overflow-hidden min-h-0 h-full border ${theme === "light" ? "bg-[#F3F1F1] border-[#D8D0D0]" : "bg-[#1B1B1B] border-[#252525]"}`} style={appearance === "dark" && previewParams.get("stage") === "previous" ? { backgroundColor: "#1b1b1b", borderColor: "transparent" } : undefined}>
            <div className="w-full h-full min-w-0 min-h-0 relative overflow-hidden">
              <div className="h-full w-full min-w-0 min-h-0 overflow-hidden">
                {width < 1024 && people.length >= 3 && (
                  <div className="absolute right-2 top-2 z-20 flex items-center gap-1.5 rounded-2xl p-1 backdrop-blur-xl">
                    {(["one","two","strip"] as const).map((mode,i) => (
                      <button key={mode} aria-pressed={resolveMobileGalleryMode(layout,people.length,stageSize.width) === mode}
                        onClick={()=>setLayout(mode)} className="h-9 min-w-9 rounded-xl border px-2 text-[11px] font-semibold inline-flex items-center justify-center gap-1.5 border-[#476783] bg-[#182f44] aria-pressed:bg-[#365a76] text-white">
                        <img className="w-4 h-4" src={"/icons/layout-"+["one-column","two-columns","one-line"][i]+"-dark.svg"} alt="" />
                        {["1","2","One line"][i]}
                      </button>
                    ))}
                  </div>
                )}
                {stageSize.width > 0 ? (
                  <Gallery<GuidePerson>
                    layoutPreset={layout}
                    items={people}
                    containerWidth={stageSize.width}
                    containerHeight={stageSize.height}
                    {...(width >= 1024 ? {rightPanelOpen: tasks} : {})}
                    renderItem={(p) => {
                      const i = people.indexOf(p);
                      const speaking = i === 0 ? mic : !!scene.speaking?.includes(i);
                      const hasTask = visible.includes(i);
                      return (
                        <div className="relative group w-full min-w-0 min-h-0" style={{ aspectRatio: "16 / 9" }}>
                          {share && i===0 ? <div className="absolute inset-0 overflow-hidden rounded-2xl bg-[#f0f3f6] text-[#23384a]"><div className="absolute inset-0 p-6" style={{filter:shareBlur?`blur(${shareBlur}px)`:undefined,transform:shareBlur?"scale(1.025)":undefined}}>{screenPreview ? <video autoPlay muted playsInline ref={node=>{if(node && node.srcObject!==screenPreview)node.srcObject=screenPreview;}} style={{width:"100%",height:"100%",objectFit:"contain"}}/> : <><div className="flex gap-2 border-b border-slate-300 pb-4 text-xs"><span className="rounded-full bg-red-300 w-2 h-2"/><span className="rounded-full bg-amber-300 w-2 h-2"/><span className="rounded-full bg-green-300 w-2 h-2"/></div><div className="flex h-full gap-6 pt-5"><aside className="w-1/5 bg-[#dbe4ed] rounded-xl p-3 text-xs leading-8">Workspace<br/>Research<br/>Notes<br/>Project</aside><article className="flex-1"><h2 className="text-xl font-semibold">Research notes</h2><p className="text-xs mt-3 mb-4">Preparing the next chapter</p>{Array.from({length:7},(_,j)=><div key={j} className="h-2 bg-slate-300 rounded mb-3" style={{width:(j%3===0?"65%":"90%")}}/>)}<div className="h-20 w-2/3 bg-[#a9c6df] rounded-xl mt-5"/></article></div></>}</div><div className="absolute left-3 bottom-3 rounded-lg bg-[#142b3f]/90 text-white px-3 py-2 text-xs">{p.name} · Screen{shareBlur?" · Light blur":""}</div></div> : <div className="absolute inset-0">
                            <VideoTile
                              tileId={`guide-${p.id}`}
                              label={p.name}
                              status={i === 0 ? status : p.status ?? null}
                              isLocal={i === 0}
                              theme={theme}
                              showBadge={i === 0 ? "Host (you)" : null}
                              avatarUrl={p.avatar || undefined}
                              micMuted={!speaking}
                              isSpeaking={speaking}
                              currentIntention={hasTask && !done ? p.task : null}
                              taskList={hasTask && done ? [{ text: p.task, completed: true }] : []}
                              showTaskOverlay
                              showBottomShade
                              participantTimeZone={p.tz}
                              showMenuButton
                              onToggleMenu={noop}
                              onOpenProfile={noop}
                            />
                          </div>}
                        </div>
                      );
                    }}
                  />
                ) : null}
              </div>
            </div>
          </div>
          {!overlay && panelView}
        </div>
      </div>
      {overlay && panelView}
      {settingsOpen && (
        <SettingsPanel open theme={theme} sidePanelTheme={theme} onClose={() => setSettingsOpen(false)}
          snowfall={appearance === "winter" ? { enabled: snowfallEnabled, onChange: setSnowfallEnabled } : undefined}
          mode="off" blurStrength={10} onBlurStrengthChange={noop} bgImageUrl="" onSetBgImageUrl={noop}
          defaultRemoteVolumePct={100} onDefaultRemoteVolumePctChange={noop} onResetAllParticipantVolumes={noop}
          onApplyMode={noop} fxError="" fxApplying={false} fxStatusText="" previewMirrored onTogglePreviewMirrored={noop}
          cameraFramingMode="fill" onChangeCameraFramingMode={noop} onUploadBg={noop} onResetBg={noop}
          devices={{ audioInputs: [], videoInputs: [], audioOutputs: [] }} selectedAudioInputId="" selectedVideoInputId="" selectedAudioOutputId=""
          onChangeAudioInput={noop} onChangeVideoInput={noop} onChangeAudioOutput={noop} echoCancellationEnabled noiseSuppressionEnabled autoGainControlEnabled
          onChangeEchoCancellation={noop} onChangeNoiseSuppression={noop} onChangeAutoGainControl={noop}
          joinSoundEnabled leaveSoundEnabled stageSoundsEnabled stageSoundsVolume={50} onChangeJoinSoundEnabled={noop} onChangeLeaveSoundEnabled={noop}
          onChangeStageSoundsEnabled={noop} onChangeStageSoundsVolume={noop}
          colorCorrectionEnabled={false} brightness={100} contrast={100} saturate={100}
          onToggleColorCorrection={noop} onChangeBrightness={noop} onChangeContrast={noop} onChangeSaturate={noop} />
      )}
      <LiveKitBottomBar
        currentStatus={status}
        onSelectStatus={setStatus}
        winterReactions={appearance === "winter"}
        theme={theme}
        isLight={theme==="light"}
        bottomBarBg={theme==="light"?"bg-[#F3F1F1]":"bg-[#1B1B1B]"}
        ctlBtnBase={roomBottomControlPalette[theme].idle}
        connected
        micOn={mic}
        camOn={cam}
        screenShareOn={share}
        screenShareOptions={<div style={{position:"absolute",right:0,top:0,width:22,height:"100%"}}><button type="button" aria-label="Screen sharing settings" aria-expanded={shareMenu} style={{top:"50%",right:0,width:22,height:34,transform:"translateY(-50%)"}} className="absolute -right-1.5 -top-1.5 z-10 flex h-[19px] w-[19px] items-center justify-center text-white" onClick={()=>setShareMenu(v=>!v)}><ChevronUp className="h-2.5 w-2.5" strokeWidth={2.4}/></button>{shareMenu && <div style={{background:"#233e55",color:"#edf7ff",zIndex:100,width:288,padding:16}} className="absolute bottom-full mb-3 left-1/2 -translate-x-1/2 rounded-2xl border shadow-lg"><div className="font-semibold text-sm mb-3">Screen sharing</div><button type="button" onClick={()=>void choosePreviewScreen()} style={{display:"block",width:"100%",padding:"8px 12px",borderRadius:8,background:"#b9dff6",color:"#18354b",marginBottom:12}}>Preview my screen</button>{screenPreview && <button type="button" onClick={()=>setScreenPreview(null)} className="text-xs mb-3">Stop preview</button>}{screenPreviewError && <p className="text-xs mb-2">{screenPreviewError}</p>}<label className="block text-sm"><span className="flex justify-between"><span>Blur strength</span><output>{shareBlur === 0 ? "Off" : shareBlur + " px"}</output></span><input className="ms-blur-strength" aria-label="Blur strength" type="range" min="0" max="8" step="0.25" value={shareBlur} onChange={event=>setShareBlur(Number(event.target.value))} style={{width:"100%",marginTop:12,"--blur-progress":`${shareBlur / 8 * 100}%`} as React.CSSProperties}/><span className="flex justify-between text-xs opacity-75"><span>Clear</span><span>Strong</span></span></label><p className="text-xs text-[#bed2e3] mt-2 leading-5">Keep your activity visible while softening text and details.</p></div>}</div>}
        onToggleMic={()=>setMic(v=>!v)}
        onToggleCam={()=>setCam(v=>!v)}
        onToggleScreenShare={()=>setShare(v=>!v)}
        onLeave={noop}
        onOpenParticipants={() => togglePanel("participants")}
        onOpenChat={() => togglePanel("chat")}
        onOpenTasks={() => togglePanel("tasks")}
        onOpenSettings={() => setSettingsOpen(true)}
        onSendReaction={noop}
        audioInputs={[]}
        videoInputs={[]}
        selectedAudioInputId=""
        selectedVideoInputId=""
        onChangeAudioInput={noop}
        onChangeVideoInput={noop}
        videoFxMode="off"
        blurStrength={10}
        onBlurStrengthChange={noop}
        backgroundPresets={[]}
        customBackgroundSlots={[]}
        onApplyVideoFx={noop}
        activePanel={panel}
        voiceUiMode={voice?"always":"off"}
        onToggleVoiceUi={()=>setVoice(v=>!v)}
        showPiP
        pipActive={false}
        onTogglePiP={noop}
        cameraMirrored
        onToggleCameraMirrored={noop}
        onOpenBugReport={noop}
        showAIHost={false}
        soundscapeActive={musicOn}
        onOpenSoundscapes={() => togglePanel("music")}
        onToggleSoundscapeMute={noop}
      />

    </div>
  );
}


const sample=GUIDE_PEOPLE.map((p,i)=>({...p,status:["skip","break","call",null][i],avatar:i===3?"":"/images/landing/hero-card-avatar-"+["sofia","alex","daniel","mark"][i]+".png"}))
demoTables.session_chat_messages = [
  { id: "c0000000-0000-4000-8000-000000000001", session_id: GUIDE_SESSION_ID, user_id: GUIDE_PEOPLE[1].id,
    scope: "general", body: "Ready for the next focus block.", created_at: new Date(Date.now() - 120_000).toISOString() },
  { id: "c0000000-0000-4000-8000-000000000002", session_id: GUIDE_SESSION_ID, user_id: GUIDE_ME,
    scope: "general", body: "Same here. Good luck, everyone!", created_at: new Date(Date.now() - 60_000).toISOString() },
];
createRoot(document.getElementById("root")!).render(<MemoryRouter><AuthProvider><RoomScene format="silent" scene={scenesFor("silent").find(s=>s.key==="focus")!} visible={[0,1,2,3]} people={sample.slice(0, Number(new URLSearchParams(location.search).get("count")) || sample.length)} musicOn={false}/></AuthProvider></MemoryRouter>)
