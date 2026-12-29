import { getRoomFocusShieldBridge } from "../../components/RoomFocusShield";
import "./room-media-menu.css";
import "./room-control-dock.css";
import { RoomStatusMenu, statusOptions } from "./RoomStatusMenu";
import { RoomStatusIcon } from "./RoomStatusIcon";
import React, { useEffect, useRef, useState } from "react";
import { AudioLines, ChevronDown, ChevronLeft, ChevronRight, ChevronUp, ImagePlus } from "lucide-react";
import {
    Icon,
    reactionEmoji,
    roomMediaControlPalette,
    type ReactionType,
    type RoomTheme,
} from "./LiveKitUI";

const REACTION_MENU_ITEMS: ReactionType[] = [
    "fire",
    "laugh",
    "thumbsUp",
    "thumbsDown",
    "heart",
    "clap",
    "ok",
    "wave",
    "celebrate",
    "clover",
    "snowflake",
];

function AIHostIcon({
    isLight,
    className = "w-5 h-5",
}: {
    isLight: boolean;
    className?: string;
}) {
    return (
        <img
            src={isLight ? "/icons/ai-host-light.svg" : "/icons/ai-host-dark.svg"}
            alt="AI Host"
            className={className}
            draggable={false}
        />
    );
}

function LayoutIcon({
    isLight,
    className = "w-5 h-5",
}: {
    isLight: boolean;
    className?: string;
}) {
    return (
        <img
            src={isLight ? "/icons/layout-light.svg" : "/icons/layout-dark.svg"}
            alt="Layout"
            className={className}
            draggable={false}
        />
    );
}

function BugReportIcon({
    isLight,
    className = "w-5 h-5",
}: {
    isLight: boolean;
    className?: string;
}) {
    return (
        <img
            src={
                isLight
                    ? "/icons/bug-report-light.svg"
                    : "/icons/bug-report-dark.svg"
            }
            alt="Report a problem"
            className={className}
            draggable={false}
        />
    );
}

function SoundscapeIcon({
    isLight,
    active = false,
    className = "w-5 h-5",
}: {
    isLight: boolean;
    active?: boolean;
    className?: string;
}) {
    // Active music uses the inverse surface (dark in light rooms, white in
    // dark rooms), so its icon must invert with that actual background too.
    const iconIsLight = active ? !isLight : isLight;
    return (
        <img
            src={iconIsLight ? "/icons/soundscape-light.svg" : "/icons/soundscape-dark.svg"}
            alt=""
            className={`${className} object-contain`}
            draggable={false}
        />
    );
}

export function LiveKitBottomBar(props: {
    theme: RoomTheme;
    isLight: boolean;

    bottomBarBg: string;
    currentStatus?: string | null;
    onSelectStatus?: (value: string | null) => void;
    ctlBtnBase: string;

    connected: boolean;
    micOn: boolean;
    camOn: boolean;
    screenShareOn: boolean;
    screenShareOptions?: React.ReactNode;
    voiceUiMode?: "off" | "always" | "hotkey";
    unreadChat?: number;
    winterReactions?: boolean;
    activePanel?: "participants" | "chat" | "tasks" | "music" | "focusshield" | "ai" | null;

    showPiP?: boolean;
    pipActive?: boolean;
    onTogglePiP?: () => void;

    showAIHost?: boolean;
    aiHostOpen?: boolean;
    onOpenAIHost?: () => void;

    showLayoutControls?: boolean;
    onOpenLayoutControls?: () => void;

    soundscapeActive?: boolean;
    soundscapeMuted?: boolean;
    onOpenAIPanel?: () => void;
    onOpenFocusShield?: () => void;
    onOpenSoundscapes?: () => void;
    onToggleSoundscapeMute?: () => void;

    onToggleMic: () => void;
    onToggleCam: () => void;
    onRefreshMediaDevices?: () => void;
    mediaDevicesLoading?: boolean;
    mediaDevicesError?: string;
    onRequestMediaDeviceAccess?: (kind: "microphone" | "camera") => void;
    audioInputs?: MediaDeviceInfo[];
    videoInputs?: MediaDeviceInfo[];
    selectedAudioInputId?: string;
    selectedVideoInputId?: string;
    onChangeAudioInput?: (deviceId: string) => void | Promise<void>;
    onChangeVideoInput?: (deviceId: string) => void | Promise<void>;
    cameraMirrored?: boolean;
    onToggleCameraMirrored?: (mirrored: boolean) => void;
    videoFxMode?: "off" | "blur" | "bg";
    blurStrength?: number;
    onBlurStrengthChange?: (strength: number) => void;
    backgroundPresets?: Array<{ id: string; label: string; url: string }>;
    customBackgroundSlots?: Array<{ id: string; label: string; dataUrl: string }>;
    selectedBackgroundUrl?: string;
    backgroundFxDisabled?: boolean;
    onApplyVideoFx?: (mode: "off" | "blur" | "bg", backgroundUrl?: string, blurStrength?: number) => void | Promise<void>;
    onSelectCustomBackground?: (slotId: string) => void | Promise<void>;
    onUploadCustomBackground?: (slotId: string, file: File) => void | Promise<void>;
    onClearCustomBackground?: (slotId: string) => void | Promise<void>;
    onToggleScreenShare: () => void;
    onToggleVoiceUi?: () => void;
    onLeave: () => void;

    onOpenParticipants: () => void;
    onOpenChat: () => void;
    onOpenTasks: () => void;
    onOpenSettings: () => void;

    onOpenBugReport?: () => void;

    onSendReaction: (type: ReactionType) => void;
}) {
    const {
        theme,
        isLight,
        bottomBarBg,
        ctlBtnBase,
        connected,
        micOn,
        camOn,
        screenShareOn,
        voiceUiMode = "off",
        unreadChat = 0,
        winterReactions = false,
        activePanel = null,

        showPiP = false,
        pipActive = false,
        onTogglePiP,

        showAIHost = false,
        aiHostOpen = false,
        onOpenAIHost,

        showLayoutControls = true,
        onOpenLayoutControls,

        soundscapeActive = false,
        soundscapeMuted = false,
        onOpenFocusShield,
        onOpenAIPanel,
        onOpenSoundscapes,
        onToggleSoundscapeMute,

        onToggleMic,
        onToggleCam,
        onRefreshMediaDevices,
        mediaDevicesLoading = false,
        mediaDevicesError = "",
        onRequestMediaDeviceAccess,
        audioInputs = [],
        videoInputs = [],
        selectedAudioInputId = "",
        selectedVideoInputId = "",
        onChangeAudioInput,
        onChangeVideoInput,
        cameraMirrored = true,
        onToggleCameraMirrored,
        videoFxMode = "off",
        blurStrength = 12,
        onBlurStrengthChange,
        backgroundPresets = [],
        customBackgroundSlots = [],
        selectedBackgroundUrl = "",
        backgroundFxDisabled = false,
        onApplyVideoFx,
        onSelectCustomBackground,
        onUploadCustomBackground,
        onClearCustomBackground,
        onToggleScreenShare,
        screenShareOptions,
        onToggleVoiceUi,
        onLeave,
        onOpenParticipants,
        onOpenChat,
        onOpenTasks,
        onOpenSettings,
        onOpenBugReport,
        onSendReaction,
    } = props;

    const [showMoreMenu, setShowMoreMenu] = useState(false);
    const [statusOpen, setStatusOpen] = useState(false);
    const statusRef = useRef<HTMLDivElement>(null);
    const selectedStatus = statusOptions.find(option => option.value && option.value === props.currentStatus);
    const statusIcon = selectedStatus?.value ?? "status";
    const statusLabel = selectedStatus?.value === "break" ? "Break"
        : selectedStatus?.value === "skip_deafened" ? "Skip me"
        : selectedStatus?.label ?? "Status";
    useEffect(() => {
        if (!statusOpen) return;
        const close = (event: PointerEvent) => {
            if (!statusRef.current?.contains(event.target as Node)) setStatusOpen(false);
        };
        const escape = (event: KeyboardEvent) => {
            if (event.key === "Escape") {
                setStatusOpen(false);
                statusRef.current?.querySelector("button")?.focus();
            }
        };
        document.addEventListener("pointerdown", close);
        document.addEventListener("keydown", escape);
        return () => {
            document.removeEventListener("pointerdown", close);
            document.removeEventListener("keydown", escape);
        };
    }, [statusOpen]);
    const [blurDraft, setBlurDraft] = useState(blurStrength);
    const [backgroundTab, setBackgroundTab] = useState<"presets" | "custom">("presets");
    const customBackgroundUploadSlotRef = useRef<string | null>(null);
    const moreMenuRef = useRef<HTMLDivElement | null>(null);

    useEffect(() => {
        const broadcastSoundscapeState = () => {
            window.dispatchEvent(
                new CustomEvent("mysession:soundscape-state", {
                    detail: {
                        active: soundscapeActive,
                        muted: soundscapeMuted,
                    },
                }),
            );
        };
        const handleToggleSoundscapeMute = () => {
            if (soundscapeActive && onToggleSoundscapeMute) {
                onToggleSoundscapeMute();
            }
        };

        window.addEventListener("mysession:toggle-soundscape-mute", handleToggleSoundscapeMute);
        window.addEventListener("mysession:request-soundscape-state", broadcastSoundscapeState);
        broadcastSoundscapeState();

        return () => {
            window.removeEventListener("mysession:toggle-soundscape-mute", handleToggleSoundscapeMute);
            window.removeEventListener("mysession:request-soundscape-state", broadcastSoundscapeState);
        };
    }, [soundscapeActive, soundscapeMuted, onToggleSoundscapeMute]);

    useEffect(() => setBlurDraft(blurStrength), [blurStrength]);

    const [showReactionsMenu, setShowReactionsMenu] = useState(false);
    const reactionsMenuRef = useRef<HTMLDivElement | null>(null);
    // Leaving needs a second tap so a mis-tap cannot end the session.
    const [leaveConfirmOpen, setLeaveConfirmOpen] = useState(false);
    const leaveConfirmRef = useRef<HTMLDivElement | null>(null);

    useEffect(() => {
        if (!leaveConfirmOpen) return;
        const onDown = (event: MouseEvent | TouchEvent) => {
            const target = event.target as Node | null;
            if (target && !leaveConfirmRef.current?.contains(target)) setLeaveConfirmOpen(false);
        };
        const onKeyDown = (event: KeyboardEvent) => {
            if (event.key === "Escape") setLeaveConfirmOpen(false);
        };
        const timer = window.setTimeout(() => setLeaveConfirmOpen(false), 8_000);
        document.addEventListener("mousedown", onDown);
        document.addEventListener("touchstart", onDown);
        document.addEventListener("keydown", onKeyDown);
        return () => {
            window.clearTimeout(timer);
            document.removeEventListener("mousedown", onDown);
            document.removeEventListener("touchstart", onDown);
            document.removeEventListener("keydown", onKeyDown);
        };
    }, [leaveConfirmOpen]);
    const [mediaMenu, setMediaMenu] = useState<"mic" | "camera" | null>(null);
    const mediaMenuRef = useRef<HTMLDivElement | null>(null);
    const backgroundUploadRef = useRef<HTMLInputElement | null>(null);

    const emitReaction = (type: ReactionType) => {
        onSendReaction(type);
    };

    useEffect(() => {
        if (!showMoreMenu) return;

        const onDown = (e: MouseEvent) => {
            const t = e.target as Node | null;
            if (!moreMenuRef.current || !t) return;
            if (!moreMenuRef.current.contains(t)) setShowMoreMenu(false);
        };

        document.addEventListener("mousedown", onDown);
        return () => document.removeEventListener("mousedown", onDown);
    }, [showMoreMenu]);

    useEffect(() => {
        if (!showReactionsMenu) return;

        const onDown = (e: MouseEvent) => {
            const t = e.target as Node | null;
            if (!reactionsMenuRef.current || !t) return;
            if (!reactionsMenuRef.current.contains(t)) setShowReactionsMenu(false);
        };

        document.addEventListener("mousedown", onDown);
        return () => document.removeEventListener("mousedown", onDown);
    }, [showReactionsMenu]);

    useEffect(() => {
        if (!mediaMenu) return;
        const onDown = (event: MouseEvent) => {
            const target = event.target as Node | null;
            if (target && !mediaMenuRef.current?.contains(target)) setMediaMenu(null);
        };
        const onKeyDown = (event: KeyboardEvent) => {
            if (event.key === "Escape") setMediaMenu(null);
        };
        document.addEventListener("mousedown", onDown);
        document.addEventListener("keydown", onKeyDown);
        return () => {
            document.removeEventListener("mousedown", onDown);
            document.removeEventListener("keydown", onKeyDown);
        };
    }, [mediaMenu]);

    const renderDeviceDiscovery = (kind: "microphone" | "camera", inputs: MediaDeviceInfo[]) => (
        <div className="px-2 pb-2 text-[11px] leading-4">
            {mediaDevicesLoading ? <p role="status" className="mb-2 opacity-60">Checking devices...</p> : null}
            {mediaDevicesError ? <p role="status" className="mb-2 text-[#ef7777]">{mediaDevicesError}</p> : null}
            {!inputs.some(device => device.deviceId && device.label.trim()) && onRequestMediaDeviceAccess ? (
                <>
                    <p className="mb-2 opacity-60">Allow {kind} access to see all available devices. This does not turn it on for the room.</p>
                    <button type="button" disabled={mediaDevicesLoading} onClick={() => onRequestMediaDeviceAccess(kind)} className="mb-2 w-full rounded-xl bg-[#5286F6] px-3 py-2 text-white disabled:opacity-50">Allow {kind} access</button>
                </>
            ) : null}
            {onRefreshMediaDevices ? <button type="button" disabled={mediaDevicesLoading} onClick={onRefreshMediaDevices} className={`w-full rounded-xl px-2 py-2 text-left disabled:opacity-50 ${menuItem}`}>Refresh devices</button> : null}
        </div>
    );

    const menuSurface = isLight
        ? "border border-black/10 bg-[#F7F7F7] text-[#2F2F2F]"
        : "border border-white/10 bg-[#222222] text-white";
    const selectedMenuItem = isLight
        ? "bg-[#DCE7F5] text-[#1C426C]"
        : "bg-[#2F2F2F] text-white";
    const menuItem = isLight
        ? "hover:bg-black/[0.055]"
        : "hover:bg-white/[0.07]";
    useEffect(() => {
        if (typeof window === "undefined" || !window.matchMedia) return;

        const mql = window.matchMedia("(min-width: 768px)");
        const onChange = () => {
            if (mql.matches) setShowMoreMenu(false);
        };

        onChange();

        try {
            mql.addEventListener("change", onChange);
            return () => mql.removeEventListener("change", onChange);
        } catch {
            // @ts-ignore
            mql.addListener(onChange);
            // @ts-ignore
            return () => mql.removeListener(onChange);
        }
    }, []);

    const pipIconTheme: RoomTheme = pipActive ? "dark" : theme;

    const centerControlClass = "h-10 w-10 rounded-2xl flex items-center justify-center transition md:h-11 md:w-11";
    const desktopFocusShield = Boolean(onOpenFocusShield && getRoomFocusShieldBridge());
    const secondaryControlsRef = useRef<HTMLDivElement>(null);
    const [controlScroll, setControlScroll] = useState({ left: false, right: false });
    useEffect(() => {
        const row = secondaryControlsRef.current;
        if (!desktopFocusShield || !row) return;
        const update = () => {
            const left = row.scrollLeft > 1;
            const right = row.scrollLeft + row.clientWidth < row.scrollWidth - 1;
            setControlScroll((previous) => previous.left === left && previous.right === right ? previous : { left, right });
        };
        const observer = new ResizeObserver(update);
        observer.observe(row);
        for (const child of row.children) observer.observe(child);
        row.addEventListener("scroll", update, { passive: true });
        update();
        return () => {
            observer.disconnect();
            row.removeEventListener("scroll", update);
        };
    }, [desktopFocusShield, Boolean(onOpenSoundscapes)]);

    const scrollControls = (direction: number) => {
        const row = secondaryControlsRef.current;
        if (!row) return;
        const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        row.scrollBy({ left: direction * Math.max(48, row.clientWidth * 0.65), behavior: reduceMotion ? "instant" : "smooth" });
    };

    const sideControlClass = "h-10 min-w-10 rounded-2xl flex items-center justify-center gap-2 px-2 transition md:h-11 lg:px-3";
    const sideControlLabelClass = "hidden lg:block text-[11px] font-normal leading-none whitespace-nowrap";
    const activeSideControlClass = isLight
        ? "bg-[#2F2F2F] text-white hover:bg-[#111111]"
        : "bg-white text-[#2F2F2F] hover:bg-white/90";
    const sideButtonClass = (panel: NonNullable<typeof activePanel>) =>
        `${sideControlClass} ${activePanel === panel ? activeSideControlClass : ctlBtnBase}`;
    const sideIconTheme = (panel: "participants" | "chat" | "tasks" | "music"): RoomTheme =>
        activePanel === panel ? (isLight ? "dark" : "light") : theme;

    const aiHostBtnClass =
        centerControlClass + " " +
        (aiHostOpen
            ? isLight
                ? "bg-[#242424] hover:bg-[#2E2E2E] text-white"
                : "bg-[#242424] hover:bg-[#2E2E2E] text-white"
            : ctlBtnBase);

    const bugReportDesktopBtn = onOpenBugReport ? (
        <button
            onClick={onOpenBugReport}
            className={`${sideControlClass} ${ctlBtnBase}`}
            title="Report a problem"
            type="button"
        >
            <BugReportIcon isLight={isLight} className="w-[20px] h-[20px]" />
            <span className={sideControlLabelClass}>Report</span>
        </button>
    ) : null;

    const layoutDesktopBtn =
        showLayoutControls && onOpenLayoutControls ? (
            <button
                onClick={onOpenLayoutControls}
                className={`${centerControlClass} ${ctlBtnBase}`}
                title="Video layout"
                type="button"
            >
                <LayoutIcon isLight={isLight} className="w-[20px] h-[20px]" />
                <span className="sr-only">Layout</span>
            </button>
        ) : null;

    const renderChatButton = (mobile = false) => (
        <button onClick={onOpenChat} className={`relative ${sideButtonClass("chat")} ${mobile ? "w-10 px-0 min-[481px]:hidden" : ""}`} title="Chat" aria-label={unreadChat ? `Chat, ${unreadChat} unread` : "Chat"} type="button">
            <Icon name="chat" theme={sideIconTheme("chat")} className="w-[20px] h-[20px]" />
            <span className={mobile ? "sr-only" : sideControlLabelClass}>Chat</span>
            {unreadChat > 0 && (
                <span className={["absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full text-[10px] font-bold flex items-center justify-center", isLight ? "bg-[#1B1B1B] text-white" : "bg-[#1B1B1B] text-white"].join(" ")}>
                    {unreadChat > 99 ? "99+" : unreadChat}
                </span>
            )}
        </button>
    );

    const participantsBtn = (
        <button onClick={onOpenParticipants} className={sideButtonClass("participants")} title="Participants" type="button">
            <Icon name="participants" theme={sideIconTheme("participants")} className="w-[20px] h-[20px]" />
            <span className={sideControlLabelClass}>People</span>
        </button>
    );

    const renderTasksButton = (mobile = false) => (
        <button onClick={onOpenTasks} className={`${sideButtonClass("tasks")} ${mobile ? "w-10 px-0 min-[481px]:hidden" : ""}`} title="Tasks" aria-label="Tasks" type="button">
            {mobile ? <span aria-hidden="true" className="h-5 w-5 bg-current" style={{ mask: 'url("/icons/tasks-light.svg") center / contain no-repeat' }} />
                : <Icon name="tasks" theme={sideIconTheme("tasks")} className="w-[20px] h-[20px]" />}
            <span className={mobile ? "sr-only" : sideControlLabelClass}>Tasks</span>
        </button>
    );

    const soundscapePlayingIndicator = soundscapeActive ? (
        <span
            className="flex h-3 items-end gap-[2px]"
            aria-label={soundscapeMuted ? "Music is playing muted" : "Music is playing"}
            role="status"
        >
            {[0, 1, 2].map((index) => (
                <span
                    key={index}
                    className={`w-[2px] rounded-full bg-[#7EE787] ${soundscapeMuted ? "h-1 opacity-55" : "animate-pulse"}`}
                    style={{
                        height: soundscapeMuted ? 4 : 6 + index * 2,
                        animationDuration: `${0.7 + index * 0.14}s`,
                        animationDelay: `${index * 0.12}s`,
                    }}
                />
            ))}
        </span>
    ) : null;

    const soundscapesBtn = onOpenSoundscapes ? (
        <div
            className={`flex items-center overflow-hidden rounded-2xl ${soundscapeActive
                ? isLight
                    ? "bg-[#242424] text-white"
                    : "bg-white text-[#2F2F2F]"
                : ""
            }`}
        >
            <button
                onClick={onOpenSoundscapes}
                className={
                    "relative " +
                    (activePanel === "music"
                        ? sideButtonClass("music")
                        : sideControlClass + " " + (soundscapeActive ? "hover:bg-white/10" : ctlBtnBase))
                }
                title={soundscapeActive ? "Background sounds playing" : "Background sounds"}
                type="button"
            >
                <SoundscapeIcon
                    isLight={activePanel === "music" ? !isLight : isLight}
                    active={activePanel === "music" ? false : soundscapeActive}
                    className="h-[20px] w-[20px]"
                />
                <span className={sideControlLabelClass}>Music</span>
                {soundscapePlayingIndicator}
            </button>

            {soundscapeActive && onToggleSoundscapeMute ? (
                <button
                    type="button"
                    onClick={onToggleSoundscapeMute}
                    className={`mr-1 flex h-8 items-center rounded-xl px-2 text-[9px] font-medium uppercase tracking-[0.04em] transition ${isLight
                        ? "bg-white/10 text-white hover:bg-white/20"
                        : "bg-black/[0.07] text-[#2F2F2F] hover:bg-black/[0.12]"
                    }`}
                    title={soundscapeMuted ? "Unmute music" : "Mute music"}
                    aria-label={soundscapeMuted ? "Unmute music" : "Mute music"}
                    aria-pressed={soundscapeMuted}
                >
                    {soundscapeMuted ? "Unmute" : "Mute"}
                </button>
            ) : null}
        </div>
    ) : null;

    const settingsBtn = (
        <button onClick={onOpenSettings} className={`${sideControlClass} ${ctlBtnBase}`} title="Settings" type="button">
            <Icon name="settings" theme={theme} className="w-[20px] h-[20px]" />
            <span className={sideControlLabelClass}>Settings</span>
        </button>
    );
    const aiHostDesktopBtn =
        showAIHost && onOpenAIHost ? (
            <button
                onClick={onOpenAIHost}
                className={aiHostBtnClass}
                title={aiHostOpen ? "AI Host is open" : "Open AI Host"}
                type="button"
            >
                <AIHostIcon isLight={aiHostOpen ? false : isLight} className="w-[20px] h-[20px]" />
                <span className="sr-only">AI Host</span>
            </button>
        ) : null;

    const pipDesktopBtn =
        showPiP && onTogglePiP ? (
            <button
                onClick={onTogglePiP}
                className={
                    centerControlClass + " " +
                    (pipActive
                        ? isLight
                            ? "bg-[#242424] hover:bg-[#2E2E2E] text-white"
                            : "bg-[#242424] hover:bg-[#2E2E2E] text-white"
                        : ctlBtnBase)
                }
                title={
                    pipActive ? "Close picture-in-picture" : "Open picture-in-picture"
                }
                type="button"
            >
                <Icon name="pip" theme={pipIconTheme} className="w-[20px] h-[20px]" />
                <span className="sr-only">PiP</span>
            </button>
        ) : null;

    return (
        <div className={`ms-room-bottombar fixed inset-x-0 bottom-0 ${showMoreMenu ? "z-[75]" : "z-50"}`}>
            <div className="w-full px-2 sm:px-4 pb-[calc(4px+env(safe-area-inset-bottom))]">
                <div
                    className={`ms-control-layout h-[60px] sm:h-[64px] grid grid-cols-[auto,1fr,auto] items-center px-2 sm:px-4 ${bottomBarBg}`}
                >
                    <div className="ms-side-dock hidden md:flex items-center justify-self-start">
                        {bugReportDesktopBtn}
                        {aiHostDesktopBtn}
                        {layoutDesktopBtn}
                        {settingsBtn}
                    </div>

                    <div className="ms-control-dock flex items-center justify-center">
                        <div className="ms-dock-more md:hidden relative" ref={moreMenuRef}>
                            <button
                                onClick={() => setShowMoreMenu((v) => !v)}
                                className={centerControlClass}
                                title="Menu"
                                aria-label="More controls"
                                aria-expanded={showMoreMenu}
                                aria-controls="room-mobile-more-menu"
                                type="button"
                            >
                                <span className={isLight ? "text-black/70" : "text-white/85"}>
                                    ⋯
                                </span>
                            </button>

                            {showMoreMenu && (
                                <div className="absolute bottom-[60px] left-0 sm:bottom-[64px]">
                                    <div
                                        id="room-mobile-more-menu"
                                        className={`max-h-[calc(100dvh-80px-env(safe-area-inset-bottom))] w-[240px] max-w-[calc(100vw-32px)] overflow-y-auto overscroll-contain rounded-2xl shadow-2xl ${isLight
                                            ? "bg-[#F3F1F1] border border-[#D8D0D0]"
                                            : "bg-[#1B1B1B] border border-transparent"
                                            }`}
                                    >
                                        {onOpenBugReport ? (
                                            <button
                                                onClick={() => {
                                                    onOpenBugReport();
                                                    setShowMoreMenu(false);
                                                }}
                                                className={`w-full px-4 py-3 text-left text-[13px] transition flex items-center gap-2 ${isLight
                                                    ? "text-black/75 hover:bg-[#E1E3E6]"
                                                    : "text-white/85 hover:bg-[#F2F3F5]/5"
                                                    }`}
                                                type="button"
                                            >
                                                <BugReportIcon
                                                    isLight={isLight}
                                                    className="w-4 h-4 opacity-90"
                                                />
                                                <span>Report a problem</span>
                                            </button>
                                        ) : null}

                                        {showAIHost && onOpenAIHost ? (
                                            <button
                                                onClick={() => {
                                                    onOpenAIHost();
                                                    setShowMoreMenu(false);
                                                }}
                                                className={`w-full px-4 py-3 text-left text-[13px] transition flex items-center gap-2 ${aiHostOpen
                                                    ? isLight
                                                        ? "bg-[#1B1B1B] text-white"
                                                        : "bg-[#1B1B1B] text-white"
                                                    : isLight
                                                        ? "text-black/75 hover:bg-[#E1E3E6]"
                                                        : "text-white/85 hover:bg-[#F2F3F5]/5"
                                                    }`}
                                                type="button"
                                            >
                                                <AIHostIcon
                                                    isLight={aiHostOpen ? false : isLight}
                                                    className="w-4 h-4 opacity-90"
                                                />
                                                <span>
                                                    {aiHostOpen ? "AI Host open" : "Open AI Host"}
                                                </span>
                                            </button>
                                        ) : null}

                                        {showLayoutControls && onOpenLayoutControls ? (
                                            <button
                                                onClick={() => {
                                                    onOpenLayoutControls();
                                                    setShowMoreMenu(false);
                                                }}
                                                className={`w-full px-4 py-3 text-left text-[13px] transition flex items-center gap-2 ${isLight
                                                    ? "text-black/75 hover:bg-[#E1E3E6]"
                                                    : "text-white/85 hover:bg-[#F2F3F5]/5"
                                                    }`}
                                                type="button"
                                            >
                                                <LayoutIcon
                                                    isLight={isLight}
                                                    className="w-4 h-4 opacity-90"
                                                />
                                                <span>Layout</span>
                                            </button>
                                        ) : null}

                                        <button
                                            onClick={() => {
                                                onOpenParticipants();
                                                setShowMoreMenu(false);
                                            }}
                                            className={`w-full px-4 py-3 text-left text-[13px] transition flex items-center gap-2 ${isLight
                                                ? "text-black/75 hover:bg-[#E1E3E6]"
                                                : "text-white/85 hover:bg-[#F2F3F5]/5"
                                                }`}
                                            type="button"
                                        >
                                            <Icon
                                                name="participants"
                                                theme={theme}
                                                className="w-4 h-4 opacity-90"
                                            />
                                            <span>Participants</span>
                                        </button>

                                        <button
                                            onClick={() => {
                                                onOpenChat();
                                                setShowMoreMenu(false);
                                            }}
                                            className={`w-full px-4 py-3 text-left text-[13px] transition flex items-center gap-2 ${isLight
                                                ? "text-black/75 hover:bg-[#E1E3E6]"
                                                : "text-white/85 hover:bg-[#F2F3F5]/5"
                                                }`}
                                            type="button"
                                        >
                                            <Icon
                                                name="chat"
                                                theme={theme}
                                                className="w-4 h-4 opacity-90"
                                            />
                                            <span>Chat</span>
                                            {unreadChat > 0 ? (
                                                <span
                                                    className={[
                                                        "ml-auto min-w-[18px] h-[18px] px-1 rounded-full text-[10px] font-bold flex items-center justify-center",
                                                        isLight
                                                            ? "bg-[#1B1B1B] text-white"
                                                            : "bg-[#1B1B1B] text-white",
                                                    ].join(" ")}
                                                >
                                                    {unreadChat > 99 ? "99+" : unreadChat}
                                                </span>
                                            ) : null}
                                        </button>

                                        <button
                                            onClick={() => {
                                                onOpenTasks();
                                                setShowMoreMenu(false);
                                            }}
                                            className={`w-full px-4 py-3 text-left text-[13px] transition flex items-center gap-2 ${isLight
                                                ? "text-black/75 hover:bg-[#E1E3E6]"
                                                : "text-white/85 hover:bg-[#F2F3F5]/5"
                                                }`}
                                            type="button"
                                        >
                                            <Icon
                                                name="tasks"
                                                theme={theme}
                                                className="w-4 h-4 opacity-90"
                                            />
                                            <span>Tasks</span>
                                        </button>

                                        <div
                                            className={
                                                isLight ? "h-px bg-black/10" : "h-px bg-white/10"
                                            }
                                        />

                                        <button
                                            onClick={() => {
                                                onOpenSettings();
                                                setShowMoreMenu(false);
                                            }}
                                            className={`w-full px-4 py-3 text-left text-[13px] transition flex items-center gap-2 ${isLight
                                                ? "text-black/75 hover:bg-[#E1E3E6]"
                                                : "text-white/85 hover:bg-[#F2F3F5]/5"
                                                }`}
                                            type="button"
                                        >
                                            <Icon
                                                name="settings"
                                                theme={theme}
                                                className="w-4 h-4 opacity-90"
                                            />
                                            <span>Settings</span>
                                        </button>

                                        {onOpenSoundscapes ? (
                                            <button
                                                onClick={() => {
                                                    onOpenSoundscapes();
                                                    setShowMoreMenu(false);
                                                }}
                                                className={`w-full px-4 py-3 text-left text-[13px] transition flex items-center gap-2 ${soundscapeActive
                                                    ? "bg-[#242424] text-white"
                                                    : isLight
                                                        ? "text-black/75 hover:bg-[#E1E3E6]"
                                                        : "text-white/85 hover:bg-[#F2F3F5]/5"
                                                    }`}
                                                type="button"
                                            >
                                                <SoundscapeIcon
                                                    isLight={isLight}
                                                    active={soundscapeActive}
                                                    className="w-4 h-4"
                                                />
                                                <span>Background sounds</span>
                                                {soundscapeActive ? (
                                                    <span className="ml-auto h-2 w-2 rounded-full bg-[#7EE787]" />
                                                ) : null}
                                            </button>
                                        ) : null}

                                        {showPiP && onTogglePiP ? (
                                            <button
                                                onClick={() => {
                                                    onTogglePiP();
                                                    setShowMoreMenu(false);
                                                }}
                                                className={`w-full px-4 py-3 text-left text-[13px] transition flex items-center gap-2 ${pipActive
                                                    ? isLight
                                                        ? "bg-[#1B1B1B] text-white"
                                                        : "bg-[#1B1B1B] text-white"
                                                    : isLight
                                                        ? "text-black/75 hover:bg-[#E1E3E6]"
                                                        : "text-white/85 hover:bg-[#F2F3F5]/5"
                                                    }`}
                                                type="button"
                                            >
                                                <Icon
                                                    name="pip"
                                                    theme={pipIconTheme}
                                                    className="w-4 h-4 opacity-90"
                                                />
                                                <span>{pipActive ? "Close PiP" : "Open PiP"}</span>
                                            </button>
                                        ) : null}
                                    </div>
                                </div>
                            )}
                        </div>

                        <div className="ms-dock-media relative" ref={mediaMenu === "mic" ? mediaMenuRef : undefined}>
                            <div className="relative">
                                <button onClick={onToggleMic} disabled={!connected} className={centerControlClass + " disabled:opacity-50 " + (!micOn ? roomMediaControlPalette.off : ctlBtnBase)} title="Toggle microphone" type="button">
                                    <Icon name={!micOn ? "mic-off" : "mic-on"} theme={!micOn ? "dark" : theme} className="h-[20px] w-[20px]" />
                                    <span className="sr-only">{micOn ? "Mic on" : "Mic off"}</span>
                                </button>
                                <button onClick={() => { if(mediaMenu !== "mic") onRefreshMediaDevices?.(); setMediaMenu((current) => current === "mic" ? null : "mic"); }} disabled={!connected} className={`absolute -right-1.5 -top-1.5 z-10 flex h-[19px] w-[19px] items-center justify-center transition disabled:opacity-30 ${isLight && micOn ? "text-[#253342]" : "text-white"}`} title="Choose microphone" aria-label="Choose microphone" aria-expanded={mediaMenu === "mic"} type="button">
                                    <ChevronUp className="h-2.5 w-2.5" strokeWidth={2.4} />
                                </button>
                            </div>
                            {mediaMenu === "mic" ? (
                                <div role="dialog" aria-label="Microphone devices" className={`ms-room-mic-menu absolute bottom-[54px] left-1/2 z-[80] w-[280px] -translate-x-1/2 overflow-y-auto rounded-2xl p-2 shadow-2xl ${menuSurface}`}>
                                    <div className="px-2 pb-2 pt-1 text-[11px] font-semibold opacity-55">Microphone</div>
                                    {renderDeviceDiscovery("microphone", audioInputs)}
                                    <div className="max-h-[230px] overflow-y-auto">
                                        {(audioInputs.length ? audioInputs : [{ deviceId: "", label: "Default microphone" } as MediaDeviceInfo]).map((device, index) => {
                                            const deviceId = device.deviceId || "";
                                            const selected = deviceId === selectedAudioInputId || (!selectedAudioInputId && index === 0);
                                            return (
                                                <button key={deviceId || `mic-${index}`} type="button" onClick={() => { void onChangeAudioInput?.(deviceId); setMediaMenu(null); }} className={`flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-left text-[12px] transition ${selected ? selectedMenuItem : menuItem}`}>
                                                    <span className="min-w-0 flex-1 truncate">{device.label || `Microphone ${index + 1}`}</span>
                                                    {selected ? <span className="text-[11px]">✓</span> : null}
                                                </button>
                                            );
                                        })}
                                    </div>
                                </div>
                            ) : null}
                        </div>

                        <div className="ms-dock-media relative" ref={mediaMenu === "camera" ? mediaMenuRef : undefined}>
                            <div className="relative">
                                <button onClick={onToggleCam} disabled={!connected} className={centerControlClass + " disabled:opacity-50 " + (!camOn ? roomMediaControlPalette.off : ctlBtnBase)} title="Toggle camera" type="button">
                                    <Icon name={!camOn ? "camera-off" : "camera-on"} theme={!camOn ? "dark" : theme} className="h-[20px] w-[20px]" />
                                    <span className="sr-only">{camOn ? "Camera" : "Cam off"}</span>
                                </button>
                                <button onClick={() => { if(mediaMenu !== "camera") onRefreshMediaDevices?.(); setMediaMenu((current) => current === "camera" ? null : "camera"); }} disabled={!connected} className={`absolute -right-1.5 -top-1.5 z-10 flex h-[19px] w-[19px] items-center justify-center transition disabled:opacity-30 ${isLight && camOn ? "text-[#253342]" : "text-white"}`} title="Camera and background" aria-label="Choose camera and background" aria-expanded={mediaMenu === "camera"} type="button">
                                    <ChevronUp className="h-2.5 w-2.5" strokeWidth={2.4} />
                                </button>
                            </div>
                            {mediaMenu === "camera" ? (
                                <div role="dialog" aria-label="Camera and backgrounds" className={`ms-room-camera-menu absolute bottom-[54px] left-1/2 z-[80] max-h-[min(560px,calc(100dvh-90px))] w-[320px] -translate-x-1/2 overflow-y-auto rounded-2xl p-2 shadow-2xl ${menuSurface}`}>
                                    <div className="px-2 pb-2 pt-1 text-[11px] font-semibold opacity-55">Camera</div>
                                    {renderDeviceDiscovery("camera", videoInputs)}
                                    <div className="max-h-[160px] overflow-y-auto">
                                        {(videoInputs.length ? videoInputs : [{ deviceId: "", label: "Default camera" } as MediaDeviceInfo]).map((device, index) => {
                                            const deviceId = device.deviceId || "";
                                            const selected = deviceId === selectedVideoInputId || (!selectedVideoInputId && index === 0);
                                            return (
                                                <button key={deviceId || `camera-${index}`} type="button" onClick={() => void onChangeVideoInput?.(deviceId)} className={`flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-left text-[12px] transition ${selected ? selectedMenuItem : menuItem}`}>
                                                    <span className="min-w-0 flex-1 truncate">{device.label || `Camera ${index + 1}`}</span>
                                                    {selected ? <span className="text-[11px]">✓</span> : null}
                                                </button>
                                            );
                                        })}
                                    </div>
                                    {onToggleCameraMirrored ? (
                                        <>
                                            <div className={`mx-2 my-2 h-px ${isLight ? "bg-black/10" : "bg-white/10"}`} />
                                            <button
                                                type="button"
                                                onClick={() => onToggleCameraMirrored(!cameraMirrored)}
                                                className={`flex w-full items-center justify-between gap-3 rounded-xl px-2.5 py-2 text-left text-[12px] transition ${menuItem}`}
                                                aria-pressed={cameraMirrored}
                                                title="Flip your camera horizontally for you and everyone in the room"
                                            >
                                                <span>Mirror camera</span>
                                                <span
                                                    className={`relative inline-flex h-5 w-9 shrink-0 rounded-full transition ${cameraMirrored ? "bg-[#5286F6]" : isLight ? "bg-black/15" : "bg-white/20"}`}
                                                    aria-hidden="true"
                                                >
                                                    <span
                                                        className={`absolute top-0.5 h-4 w-4 rounded-full bg-white shadow-sm transition-transform ${cameraMirrored ? "translate-x-[18px]" : "translate-x-0.5"}`}
                                                    />
                                                </span>
                                            </button>
                                        </>
                                    ) : null}
                                    {!backgroundFxDisabled && onApplyVideoFx ? (
                                        <>
                                            <div className={`mx-2 my-2 h-px ${isLight ? "bg-black/10" : "bg-white/10"}`} />
                                            <div className={`grid grid-cols-2 rounded-xl p-1 ${isLight ? "bg-black/[0.04]" : "bg-white/[0.06]"}`}>
                                                <button type="button" onClick={() => setBackgroundTab("presets")} className={`rounded-lg px-2 py-1.5 text-[10px] font-semibold transition ${backgroundTab === "presets" ? selectedMenuItem + " shadow-sm" : menuItem}`}>Backgrounds</button>
                                                <button type="button" onClick={() => setBackgroundTab("custom")} className={`rounded-lg px-2 py-1.5 text-[10px] font-semibold transition ${backgroundTab === "custom" ? selectedMenuItem + " shadow-sm" : menuItem}`}>Custom</button>
                                            </div>
                                            {backgroundTab === "presets" ? (
                                                <>
                                                    <div className="mt-2 grid grid-cols-2 gap-1.5">
                                                        <button type="button" onClick={() => void onApplyVideoFx("off")} className={`rounded-xl px-2 py-2 text-[10px] font-semibold transition ${videoFxMode === "off" ? selectedMenuItem : menuItem}`}>None</button>
                                                        <button type="button" onClick={() => void onApplyVideoFx("blur", undefined, blurDraft)} className={`rounded-xl px-2 py-2 text-[10px] font-semibold transition ${videoFxMode === "blur" ? selectedMenuItem : menuItem}`}>Blur</button>
                                                    </div>
                                                    {videoFxMode === "blur" ? (
                                                        <div className={`mt-2 rounded-xl px-2.5 py-2 ${isLight ? "bg-black/[0.04]" : "bg-white/[0.06]"}`}>
                                                            <div className="flex items-center justify-between gap-3 text-[10px]"><span className="font-medium opacity-60">Blur strength</span><span className="font-semibold">{blurDraft}</span></div>
                                                            <input type="range" min={4} max={30} step={1} value={blurDraft} aria-label="Blur strength" className="mt-2 w-full accent-[#5286F6]" onChange={(event) => { const value = Number(event.currentTarget.value); setBlurDraft(value); onBlurStrengthChange?.(value); }} onPointerUp={(event) => void onApplyVideoFx("blur", undefined, Number(event.currentTarget.value))} onKeyUp={(event) => void onApplyVideoFx("blur", undefined, Number(event.currentTarget.value))} />
                                                            <div className="mt-0.5 flex justify-between text-[9px] opacity-40"><span>Soft</span><span>Strong</span></div>
                                                        </div>
                                                    ) : null}
                                                    <div className="mt-2 grid grid-cols-2 gap-1.5">
                                                        {backgroundPresets.map((preset) => {
                                                            const selected = videoFxMode === "bg" && selectedBackgroundUrl === preset.url;
                                                            return (
                                                                <button key={preset.id} type="button" onClick={() => void onApplyVideoFx("bg", preset.url)} className={`group overflow-hidden rounded-xl text-left transition ${selected ? "ring-2 ring-[#5286F6]" : "ring-1 ring-black/10"}`}>
                                                                    <img src={preset.url} alt="" className="aspect-[16/7] w-full object-cover transition group-hover:scale-[1.03]" />
                                                                    <span className="block truncate px-2 py-1.5 text-[10px] font-semibold">{preset.label}</span>
                                                                </button>
                                                            );
                                                        })}
                                                    </div>
                                                </>
                                            ) : (
                                                <>
                                                    <div className="mt-2 grid grid-cols-3 gap-1.5">
                                                        {customBackgroundSlots.map((slot) => {
                                                            const selected = Boolean(slot.dataUrl) && videoFxMode === "bg" && selectedBackgroundUrl === slot.dataUrl;
                                                            return (
                                                                <div key={slot.id} className={`group relative overflow-hidden rounded-xl transition ${selected ? "ring-2 ring-[#5286F6]" : "ring-1 ring-black/10"}`}>
                                                                    <button type="button" onClick={() => { if (slot.dataUrl) { void onSelectCustomBackground?.(slot.id); } else { customBackgroundUploadSlotRef.current = slot.id; backgroundUploadRef.current?.click(); } }} className={`flex aspect-[4/3] w-full flex-col items-center justify-center gap-1 overflow-hidden text-[9px] font-medium ${isLight ? "bg-black/[0.035]" : "bg-white/[0.05]"}`}>
                                                                        {slot.dataUrl ? <img src={slot.dataUrl} alt="" className="h-full w-full object-cover" /> : <><ImagePlus className="h-4 w-4 opacity-55" /><span className="opacity-60">Upload</span></>}
                                                                    </button>
                                                                    <div className={`flex items-center justify-between gap-1 px-1.5 py-1 ${isLight ? "bg-white" : "bg-[#252525]"}`}>
                                                                        <span className="truncate text-[9px] font-semibold">{slot.label}</span>
                                                                        {slot.dataUrl ? <div className="flex items-center gap-1"><button type="button" onClick={() => { customBackgroundUploadSlotRef.current = slot.id; backgroundUploadRef.current?.click(); }} className="text-[8px] opacity-55 transition hover:opacity-100" aria-label={`Replace ${slot.label}`}>Replace</button><button type="button" onClick={() => void onClearCustomBackground?.(slot.id)} className="text-[12px] leading-none opacity-45 transition hover:opacity-100" aria-label={`Clear ${slot.label}`}>×</button></div> : null}
                                                                    </div>
                                                                </div>
                                                            );
                                                        })}
                                                    </div>
                                                    <p className="px-1 pt-2 text-[9px] leading-4 opacity-45">Choose a slot to upload. Saved backgrounds stay available on this device.</p>
                                                </>
                                            )}
                                            <input ref={backgroundUploadRef} type="file" accept="image/*" className="hidden" onChange={(event) => { const file = event.currentTarget.files?.[0]; event.currentTarget.value = ""; const slotId = customBackgroundUploadSlotRef.current; customBackgroundUploadSlotRef.current = null; if (file && slotId) void onUploadCustomBackground?.(slotId, file); }} />
                                        </>
                                    ) : null}
                                </div>
                            ) : null}
                        </div>
                        {renderTasksButton(true)}
                        <div className="relative flex" style={screenShareOptions ? {width:58} : undefined}>
                        <button
                            style={screenShareOptions ? {width:58,paddingRight:16} : undefined}
                            onClick={onToggleScreenShare}
                            disabled={!connected}
                            className={
                                centerControlClass + " max-[481px]:hidden disabled:opacity-50 " +
                                (screenShareOn
                                    ? roomMediaControlPalette.sharing
                                    : ctlBtnBase)
                            }
                            title="Share screen"
                            type="button"
                        >
                            <Icon
                                name="screen-share"
                                theme={screenShareOn ? "dark" : theme}
                                className="w-[20px] h-[20px]"
                            />
                            <span className="sr-only">Share</span>
                        </button>

                        {screenShareOptions}
                        </div>
                        {renderChatButton(true)}
                        {onToggleVoiceUi ? (
                            <button
                                onClick={onToggleVoiceUi}
                                disabled={!connected}
                                className={
                                    "relative " + centerControlClass + " max-[481px]:hidden disabled:opacity-50 " +
                                    (voiceUiMode === "always"
                                        ? "bg-[#5286F6] hover:bg-[#4678E4] text-white"
                                        : voiceUiMode === "hotkey"
                                            ? "bg-[#6657D9] hover:bg-[#594BC7] text-white"
                                            : ctlBtnBase)
                                }
                                title={voiceUiMode === "off" ? "Voice controls off — click for always listening" : voiceUiMode === "always" ? "Always listening — click for hotkey mode" : "Hotkey mode — click to turn off"}
                                aria-pressed={voiceUiMode !== "off"}
                                type="button"
                            >
                                <AudioLines
                                    aria-hidden="true"
                                    className={`h-[20px] w-[20px] ${voiceUiMode !== "off" ? "text-white" : isLight ? "text-[#2F2F2F]" : "text-white"}`}
                                    strokeWidth={2}
                                />
                                {voiceUiMode === "hotkey" ? (
                                    <span className="absolute right-1 top-1 rounded bg-white/20 px-1 text-[7px] font-bold leading-3 text-white" aria-hidden="true">H</span>
                                ) : null}
                                <span className="sr-only">Voice UI</span>
                            </button>
                        ) : null}

                        <div className="relative" ref={reactionsMenuRef}>
                            <button
                                onClick={() => setShowReactionsMenu((v) => !v)}
                                className={`${centerControlClass} ${ctlBtnBase}`}
                                title="Reactions"
                                type="button"
                            >
                                <Icon name="reaction" theme={theme} className="w-[20px] h-[20px]" />
                                <span className="sr-only">React</span>
                            </button>

                            {showReactionsMenu && (
                                <div
                                    role="group"
                                    aria-label="Room reactions"
                                    className={`z-[80] rounded-2xl shadow-xl max-sm:fixed max-sm:bottom-[calc(4.35rem+env(safe-area-inset-bottom))] max-sm:left-1/2 max-sm:grid max-sm:w-[min(19.25rem,calc(100vw-1rem))] max-sm:-translate-x-1/2 max-sm:grid-cols-5 max-sm:gap-1 max-sm:p-1.5 sm:absolute sm:bottom-[54px] sm:left-1/2 sm:flex sm:-translate-x-1/2 sm:items-center sm:gap-2 sm:whitespace-nowrap sm:px-3 sm:py-2 sm:text-[26px] md:bottom-[58px] ${isLight
                                        ? "bg-[#F3F1F1] border border-[#D8D0D0]"
                                        : "bg-[#1B1B1B] border border-transparent"
                                        }`}
                                >
                                    {REACTION_MENU_ITEMS.filter((t) => winterReactions || t !== "snowflake").map((t) => (
                                        <button
                                            key={t}
                                            onClick={() => {
                                                emitReaction(t);
                                            }}
                                            className="transition hover:scale-[1.06] max-sm:flex max-sm:h-11 max-sm:items-center max-sm:justify-center max-sm:rounded-xl max-sm:text-[1.65rem] max-sm:leading-none"
                                            title={t}
                                            type="button"
                                        >
                                            {reactionEmoji[t]}
                                        </button>
                                    ))}
                                </div>
                            )}
                        </div>

                        <div className="hidden md:block">
                            {pipDesktopBtn}
                        </div>
                        {props.onSelectStatus && (
                            <div className="ms-control-status relative" ref={statusRef}>
                                <button type="button" title={selectedStatus?.label ?? "Change status"} aria-label={`Change status: ${selectedStatus?.label ?? "No status"}`}
                                    aria-expanded={statusOpen} disabled={!connected}
                                    className="ms-status-trigger" data-status={selectedStatus?.value}
                                    onClick={() => setStatusOpen(open => !open)}>
                                    <RoomStatusIcon value={statusIcon} size={20} />
                                    <span>{statusLabel}</span>
                                    <ChevronDown size={13} />
                                </button>
                                {statusOpen && (
                                    <div className="ms-status-options">
                                        <RoomStatusMenu isLight={isLight} currentStatus={props.currentStatus ?? null}
                                            onSelect={next => {
                                                setStatusOpen(false);
                                                props.onSelectStatus?.(next);
                                            }} />
                                    </div>
                                )}
                            </div>
                        )}
                        <div className="relative" ref={leaveConfirmRef}>
                            <button
                                onClick={() => setLeaveConfirmOpen((open) => !open)}
                                className="h-10 w-10 rounded-2xl bg-[#F65252] hover:bg-[#E64545] text-white flex items-center justify-center transition md:h-11 md:w-11"
                                title="Leave room"
                                aria-label="Leave room"
                                aria-haspopup="dialog"
                                aria-expanded={leaveConfirmOpen}
                                type="button"
                            >
                                <Icon name="leave" theme="dark" className="h-5 w-5" />
                            </button>

                            {leaveConfirmOpen && (
                                <div
                                    role="dialog"
                                    aria-label="Leave the room?"
                                    className={`absolute bottom-[54px] right-0 w-[220px] rounded-2xl p-3 shadow-xl sm:bottom-[58px] md:left-1/2 md:right-auto md:-translate-x-1/2 ${menuSurface}`}
                                >
                                    <div className="text-[13px] font-semibold">Leave the room?</div>
                                    <div className="mt-3 flex items-center gap-2">
                                        <button
                                            type="button"
                                            onClick={() => setLeaveConfirmOpen(false)}
                                            className={`h-9 flex-1 rounded-xl text-[12px] font-semibold transition ${menuItem}`}
                                        >
                                            Stay
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => {
                                                setLeaveConfirmOpen(false);
                                                onLeave();
                                            }}
                                            className="h-9 flex-1 rounded-xl bg-[#F65252] text-[12px] font-semibold text-white transition hover:bg-[#E64545]"
                                        >
                                            Leave
                                        </button>
                                    </div>
                                </div>
                            )}
                        </div>
                    </div>

                    <div className={`${desktopFocusShield ? "ms-extended-controls" : "ms-side-controls"} relative flex min-w-0 items-center justify-end gap-1`}>
                        {desktopFocusShield && (
                            <button type="button" aria-label="Scroll room controls left" disabled={!controlScroll.left}
                                className={`hidden h-8 w-6 shrink-0 place-items-center rounded-lg md:grid ${ctlBtnBase} ${!controlScroll.left && !controlScroll.right ? "invisible" : "disabled:opacity-30"}`}
                                onClick={() => scrollControls(-1)}><ChevronLeft size={16} aria-hidden="true" /></button>
                        )}
                        <div ref={secondaryControlsRef} className={`ms-side-dock hidden min-w-0 items-center [&>*]:shrink-0 md:flex ${desktopFocusShield ? "max-w-[min(35vw,24rem)] overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" : ""}`}>
                            {participantsBtn}
                            {renderChatButton()}
                            {renderTasksButton()}
                            {soundscapesBtn}
                            {desktopFocusShield && (
                                <button type="button" aria-label="FocusShield" title="FocusShield"
                                    aria-pressed={activePanel === "focusshield"} onClick={onOpenFocusShield}
                                    className={`${sideControlClass} ${activePanel === "focusshield" ? "bg-white text-[#2F2F2F] hover:bg-white/90" : "bg-[#242424] text-white hover:bg-[#2E2E2E]"}`}>
                                    <span aria-hidden="true" className={`h-5 w-5 shrink-0 [mask:url(/icons/focusshield-control.png)_center/contain_no-repeat] ${activePanel === "focusshield" ? "bg-[#2F2F2F]" : "bg-white"}`} />
                                    <span className={sideControlLabelClass}>FocusShield</span>
                                </button>
                            )}
                            {desktopFocusShield && onOpenAIPanel && (
                                <button type="button" aria-label="AI Panel" title="AI Panel · Coming soon"
                                    aria-pressed={activePanel === "ai"} onClick={onOpenAIPanel} className={sideButtonClass("ai")}>
                                    <span aria-hidden="true" className="text-lg leading-none">✦</span>
                                    <span className={sideControlLabelClass}>AI Panel</span>
                                </button>
                            )}
                        </div>
                        {desktopFocusShield && (
                            <button type="button" aria-label="Scroll room controls right" disabled={!controlScroll.right}
                                className={`hidden h-8 w-6 shrink-0 place-items-center rounded-lg md:grid ${ctlBtnBase} ${!controlScroll.left && !controlScroll.right ? "invisible" : "disabled:opacity-30"}`}
                                onClick={() => scrollControls(1)}><ChevronRight size={16} aria-hidden="true" /></button>
                        )}
                    </div>
                </div>
            </div>
        </div>
    );
}
