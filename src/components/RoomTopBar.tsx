import "./room-appearance.css";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { SessionStageBar } from "./SessionStageBar";
import { RoomStageTimer } from "./RoomStageTimer";
import { Icon, ParticipantsSmartIcon, type RoomTheme } from "./VideoControls";
import { Pencil } from "lucide-react";

export type RoomAppearance = RoomTheme | "winter";

type HostProfile = {
    id: string;
    full_name: string;
    avatar_url?: string | null;
    bio?: string | null;
};

type Stage = {
    name: string;
    kind?: string;
    duration: number;
    color: string;
    type: string;
    durationSeconds?: number;
};

type RoomTopBarProps = {
    theme: RoomTheme;

    sessionTitle: string;
    participantsCount: number;
    maxParticipants: number;

    isSilentRoom: boolean;
    stages: Stage[];
    stagebarStartTime: string;
    stagebarCycleSeconds?: number;
    remainingTime: string;
    currentStage?: Stage | null;

    hostProfile?: HostProfile | null;
    isInfiniteRoom?: boolean;
    activeRoomHostProfile?: HostProfile | null;
    isCurrentUserActiveRoomHost?: boolean;
    canStepInAsHost?: boolean;
    activeRoomHostBusy?: boolean;
    activeRoomHostError?: string;
    onStepInAsHost?: () => void;
    onStepDownAsHost?: () => void;

    onToggleTheme: () => void;
    appearance?: RoomAppearance;
    onAppearanceChange?: (appearance: RoomAppearance) => void;
    onOpenHostProfile?: () => void;

    onHoverStage?: (s: Stage | null) => void;

    canEditTimeline?: boolean;
    onEditTimeline?: () => void;
};

function MusicVolumeIcon({
    muted,
    isLight,
    className = "w-5 h-5",
}: {
    muted: boolean;
    isLight: boolean;
    className?: string;
}) {
    return (
        <img
            src={muted ? "/icons/volume.svg" : "/icons/volume-up.svg"}
            alt=""
            className={`${className} object-contain ${isLight ? "" : "brightness-0 invert"}`}
            draggable={false}
            aria-hidden="true"
        />
    );
}

export default function RoomTopBar(props: RoomTopBarProps) {
    const {
        theme,
        sessionTitle,
        participantsCount,
        maxParticipants,
        isSilentRoom,
        stages,
        stagebarStartTime,
        stagebarCycleSeconds,
        remainingTime,
        currentStage,
        hostProfile,
        isInfiniteRoom = false,
        activeRoomHostProfile,
        isCurrentUserActiveRoomHost = false,
        canStepInAsHost = false,
        activeRoomHostBusy = false,
        activeRoomHostError = "",
        onStepInAsHost,
        onStepDownAsHost,
        onToggleTheme,
        appearance,
        onAppearanceChange,
        onOpenHostProfile,
        onHoverStage,
        canEditTimeline = false,
        onEditTimeline,
    } = props;

    const isLight = theme === "light";
    const titleRef = useRef<HTMLParagraphElement | null>(null);
    const [titleTruncated, setTitleTruncated] = useState(false);
    const [mobileMusicState, setMobileMusicState] = useState({
        active: false,
        muted: false,
    });

    useEffect(() => {
        const handleState = (event: Event) => {
            const detail = (event as CustomEvent<{ active?: boolean; muted?: boolean }>).detail;
            if (!detail) return;
            setMobileMusicState({
                active: detail.active === true,
                muted: detail.muted === true,
            });
        };

        window.addEventListener("mysession:soundscape-state", handleState);
        window.dispatchEvent(new Event("mysession:request-soundscape-state"));
        return () => window.removeEventListener("mysession:soundscape-state", handleState);
    }, []);

    useEffect(() => {
        const title = titleRef.current;
        if (!title) return;
        const measure = () => setTitleTruncated(title.scrollWidth > title.clientWidth + 1);
        measure();
        const observer = typeof ResizeObserver !== "undefined" ? new ResizeObserver(measure) : null;
        if (observer) observer.observe(title);
        else window.addEventListener("resize", measure);
        return () => {
            observer?.disconnect();
            if (!observer) window.removeEventListener("resize", measure);
        };
    }, [sessionTitle]);

    // No border or inner padding around the bar itself: it saves space in the room.
    const topBarBg = isLight
        ? "bg-[#F3F1F1]/95"
        : "bg-[#1B1B1B]";

    const chipBg = isLight
        ? "bg-[#E1E3E6] border border-[#CFCFCF]"
        : "bg-[#1B1B1B] border border-[#252525]";

    const strongText = isLight ? "text-black/85" : "text-[#F1F1F1]/90";
    const mutedText = isLight ? "text-black/65" : "text-white/80";

    const renderMobileMusicMute = () => (
        <button
            type="button"
            onClick={() => window.dispatchEvent(new Event("mysession:toggle-soundscape-mute"))}
            disabled={!mobileMusicState.active}
            className={[
                "lg:hidden flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border transition",
                "disabled:cursor-default disabled:opacity-35",
                isLight
                    ? "border-[#CFCFCF] bg-[#E1E3E6] text-[#2F2F2F] hover:bg-[#E0E0E0]"
                    : "border-[#2B2B2B] bg-white/5 text-white hover:bg-[#F2F3F5]/10",
            ].join(" ")}
            title={mobileMusicState.muted ? "Unmute background music" : "Mute background music"}
            aria-label={mobileMusicState.muted ? "Unmute background music" : "Mute background music"}
            aria-pressed={mobileMusicState.muted}
        >
            <MusicVolumeIcon muted={mobileMusicState.muted} isLight={isLight} className="h-[20px] w-[20px]" />
        </button>
    );

    const switchTrack =
        "w-[84px] max-[480px]:w-[78px] h-[32px] rounded-full border relative transition flex items-center px-[3px]";

    const switchTrackCls = isLight
        ? "bg-[#E1E3E6] border-[#CFCFCF] hover:bg-[#E0E0E0]"
        : "bg-white/5 border-[#2B2B2B] hover:bg-[#F2F3F5]/10";

    const switchThumb =
        "absolute top-[2px] w-[26px] h-[26px] rounded-full shadow-md transition-transform bg-white flex items-center justify-center";

    const thumbTranslate = isLight ? "translateX(0px)" : "translateX(52px)";

    const appearanceOptions = ["light", "winter", "dark"] as const;
    const currentAppearance = appearance ?? theme;
    const renderAppearanceSwitch = () => (
        <div className="room-appearance-switch" role="group" aria-label="Room theme"
            data-appearance={currentAppearance} style={{ "--appearance-position": appearanceOptions.indexOf(currentAppearance) } as CSSProperties}>
            <span className="room-appearance-thumb" aria-hidden="true" />
            {appearanceOptions.map((option) => (
                <button key={option} type="button" aria-label={`${option} room theme`}
                    aria-pressed={currentAppearance === option} title={option}
                    onClick={() => onAppearanceChange?.(option)}>
                    {option === "winter"
                        ? <span className="room-appearance-snowflake" aria-hidden="true" />
                        : <Icon name={option === "light" ? "theme-sun" : "theme-moon"} theme={currentAppearance === option ? "light" : "dark"} className="h-3.5 w-3.5 room-appearance-original-icon" alt="" />}
                </button>
            ))}
        </div>
    );

    const normalizedSessionTitle = String(sessionTitle || "").trim().toLowerCase();
    const effectiveSilentRoom =
        isSilentRoom ||
        normalizedSessionTitle === "🤫 silent room - 24/7" ||
        normalizedSessionTitle === "silent · cameras on 24/7";

    const showTimer = !effectiveSilentRoom && stages.length > 0 && !!stagebarStartTime;
    const showStageBar =
        !effectiveSilentRoom && stages.length > 0 && !!stagebarStartTime;

    const showEditTimeline =
        showStageBar && !!canEditTimeline && typeof onEditTimeline === "function";

    const [showStepInPrompt, setShowStepInPrompt] = useState(false);
    const shouldRotateHostPrompt =
        isInfiniteRoom && canStepInAsHost && !activeRoomHostProfile;

    useEffect(() => {
        setShowStepInPrompt(false);
        if (!shouldRotateHostPrompt) return;

        const firstSwitch = window.setTimeout(() => setShowStepInPrompt(true), 1800);
        const rotation = window.setInterval(
            () => setShowStepInPrompt((visible) => !visible),
            3600,
        );
        return () => {
            window.clearTimeout(firstSwitch);
            window.clearInterval(rotation);
        };
    }, [shouldRotateHostPrompt]);

    const ownerId = String(hostProfile?.id || "").toLowerCase();
    const activeHostId = String(activeRoomHostProfile?.id || "").toLowerCase();
    const ownerIsActive = !!ownerId && activeHostId === ownerId;
    const temporaryHostProfile =
        activeRoomHostProfile && !ownerIsActive ? activeRoomHostProfile : null;

    const renderInfiniteHostControl = (compact = false) => {
        const surface = isLight
            ? "border-[#CFCFCF] bg-[#E1E3E6] text-black/75 hover:bg-[#E0E0E0]"
            : "border-[#2B2B2B] bg-[#1B1B1B]/60 text-[#F1F1F1]/85 hover:bg-[#242424]";
        const size = compact ? "w-[68px] h-8 px-1 text-[10px]" : "w-[190px] h-9 px-3 text-[12px]";
        const common = `${size} rounded-xl border font-inter transition overflow-hidden`;

        if (temporaryHostProfile) {
            const hostName = String(temporaryHostProfile.full_name || "Participant");
            if (isCurrentUserActiveRoomHost && typeof onStepDownAsHost === "function") {
                return (
                    <button
                        type="button"
                        onClick={onStepDownAsHost}
                        disabled={activeRoomHostBusy}
                        className={`group relative ${common} ${surface} disabled:opacity-50`}
                        title={activeRoomHostError || "Step down as the temporary host"}
                    >
                        <span className="absolute inset-0 flex items-center justify-center gap-1.5 transition-all duration-300 group-hover:-translate-y-2 group-hover:opacity-0">
                            <ParticipantsSmartIcon theme={theme} className="h-4 w-4 opacity-90" />
                            <span className="truncate"><span className="font-light">Host:</span> <strong>{hostName}</strong></span>
                        </span>
                        <span className="absolute inset-0 flex translate-y-2 items-center justify-center font-semibold opacity-0 transition-all duration-300 group-hover:translate-y-0 group-hover:opacity-100">
                            {activeRoomHostBusy ? "Updating…" : "Step down"}
                        </span>
                    </button>
                );
            }

            return (
                <span
                    className={`flex items-center justify-center gap-1.5 ${common} ${surface}`}
                    title={`Active host: ${hostName}`}
                >
                    <ParticipantsSmartIcon theme={theme} className="h-4 w-4 opacity-90" />
                    <span className="truncate"><span className="font-light">Host:</span> <strong>{hostName}</strong></span>
                </span>
            );
        }

        if (shouldRotateHostPrompt && typeof onStepInAsHost === "function") {
            return (
                <button
                    type="button"
                    onClick={showStepInPrompt ? onStepInAsHost : onOpenHostProfile}
                    disabled={activeRoomHostBusy}
                    className={`relative ${common} ${surface} disabled:opacity-50`}
                    title={activeRoomHostError || (showStepInPrompt ? "Step in as the temporary host" : "Session owner profile")}
                    aria-label={showStepInPrompt ? "Step in as host" : "Open session owner profile"}
                >
                    <span className={`absolute inset-0 flex items-center justify-center gap-1.5 transition-all duration-500 ${showStepInPrompt ? "-translate-y-2 opacity-0" : "translate-y-0 opacity-100"}`}>
                        <ParticipantsSmartIcon theme={theme} className="h-4 w-4 opacity-90" />
                        <span className="truncate">{compact ? "Host" : <><span className="font-light">Session owner:</span> <strong>{String(hostProfile?.full_name || "Owner")}</strong></>}</span>
                    </span>
                    <span className={`absolute inset-0 flex items-center justify-center font-semibold transition-all duration-500 ${showStepInPrompt ? "translate-y-0 opacity-100" : "translate-y-2 opacity-0"}`}>
                        {activeRoomHostBusy ? "Claiming…" : compact ? "Host now" : "Step in as host"}
                    </span>
                </button>
            );
        }

        return hostProfile ? (
            <button
                type="button"
                onClick={onOpenHostProfile}
                className={`flex items-center justify-center gap-1.5 ${common} ${surface}`}
                title={ownerIsActive ? "Session owner is hosting" : "Session owner profile"}
            >
                <ParticipantsSmartIcon theme={theme} className="h-4 w-4 opacity-90" />
                <span className="truncate">{compact ? "Host" : <><span className="font-light">Session owner:</span> <strong>{String(hostProfile.full_name || "Owner")}</strong></>}</span>
            </button>
        ) : null;
    };

    return (
        <div
            // The room tooltip extends below this bar. Lift the whole stacking
            // context above the later video grid; its own z-index cannot escape
            // this isolated parent, but fixed room overlays remain above z-60.
            data-room-tone={theme} className={`ms-room-topbar font-inter relative isolate z-[60] flex min-w-0 w-full rounded-2xl overflow-visible ${topBarBg}`}
        >
            {/* No inner padding: the bar has no border and blends into the room, so padding was only lost space. */}
            <div className="min-w-0 flex-1 overflow-visible">
                <div className="flex flex-col gap-2 max-[480px]:gap-2 overflow-visible">
                    <div className="relative z-40 flex min-w-0 items-center justify-between gap-3">
                        <div className="min-w-0 flex-1 lg:max-w-[280px] lg:flex-none">
                            <div className="flex items-center gap-2 min-w-0">
                                <div
                                    className="group relative z-40 min-w-0 flex-1 rounded-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#5286F6]"
                                    tabIndex={titleTruncated ? 0 : undefined}
                                    aria-label={titleTruncated ? sessionTitle || "Session" : undefined}
                                >
                                    <p ref={titleRef} className={`truncate font-inter font-semibold text-[13px] sm:text-[18px] ${strongText}`}>
                                        {sessionTitle || "Session"}
                                    </p>
                                    {titleTruncated && (
                                        <span
                                            aria-hidden="true"
                                            className={`pointer-events-none invisible absolute left-0 top-full z-[80] mt-2 w-max max-w-[min(420px,80vw)] whitespace-normal break-words rounded-xl border px-3 py-2 text-left font-inter text-[12px] font-medium leading-5 opacity-0 shadow-xl group-hover:visible group-hover:opacity-100 group-focus-within:visible group-focus-within:opacity-100 ${isLight ? "border-[#D8D0D0] bg-white text-[#2F2F2F]" : "border-[#343434] bg-[#242424] text-white"}`}
                                        >
                                            {sessionTitle || "Session"}
                                        </span>
                                    )}
                                </div>

                                <span
                                    className={[
                                        "shrink-0 px-1.5 py-[3px] rounded-lg border text-[10px] sm:px-2 sm:text-[12px] font-inter tabular-nums",
                                        chipBg,
                                        mutedText,
                                    ].join(" ")}
                                    title="Participants now / limit"
                                >
                                    {participantsCount}/{maxParticipants}
                                </span>
                            </div>
                        </div>

                        {showStageBar && (
                            <div className="relative z-30 hidden min-w-[220px] flex-1 overflow-visible lg:block">
                                <div className="group relative z-30 overflow-visible">
                                    {showEditTimeline && (
                                        <button
                                            type="button"
                                            onClick={onEditTimeline}
                                            className={[
                                                "absolute right-0 -top-7 z-20 rounded-lg px-2 py-1 text-[10px] font-semibold border shadow-lg transition",
                                                "opacity-0 group-hover:opacity-100 group-focus-within:opacity-100",
                                                isLight
                                                    ? "bg-[#F2F3F5] border-[#CFCFCF] text-black/75 hover:bg-[#E1E3E6]"
                                                    : "bg-[#1B1B1B] border-[#2B2B2B] text-white/85 hover:bg-[#242424]",
                                            ].join(" ")}
                                            title="Edit timeline"
                                        >
                                            Edit
                                        </button>
                                    )}
                                    <SessionStageBar
                                        stages={stages as any}
                                        startTime={stagebarStartTime}
                                        cycleSeconds={stagebarCycleSeconds}
                                        repeat={isInfiniteRoom}
                                        onHoverStage={onHoverStage as any}
                                        progressStyle="tick"
                                        tickEveryMs={1000}
                                        theme={theme}
                                        tooltipPlacement="bottom"
                                    />
                                </div>
                            </div>
                        )}

                        <div className="relative z-10 hidden lg:flex items-center gap-2 shrink-0">
                            {showTimer && <RoomStageTimer theme={theme} remainingTime={remainingTime} currentStage={currentStage} />}

                            {onAppearanceChange ? renderAppearanceSwitch() : (<button
                                onClick={onToggleTheme}
                                className={`${switchTrack} ${switchTrackCls}`}
                                title="Toggle theme"
                                aria-label="Toggle theme"
                                type="button"
                            >
                                <div
                                    className={switchThumb}
                                    style={{ transform: thumbTranslate }}
                                >
                                    <Icon
                                        name={isLight ? "theme-sun" : "theme-moon"}
                                        theme={theme}
                                        className="w-4 h-4 text-black/80"
                                    />
                                </div>
                            </button>)}

                            {renderMobileMusicMute()}

                            {!isInfiniteRoom && !!hostProfile && (
                                <button
                                    onClick={onOpenHostProfile}
                                    className={`flex items-center gap-2 px-3 py-1.5 rounded-xl border transition text-[13px] ${isLight
                                        ? "border-[#CFCFCF] bg-[#E1E3E6] hover:bg-[#E0E0E0] text-black/75"
                                        : "border-[#2B2B2B] bg-[#1B1B1B]/60 hover:bg-[#242424] text-[#F1F1F1]/85"
                                        }`}
                                    title="Host profile"
                                    type="button"
                                >
                                    <ParticipantsSmartIcon
                                        theme={theme}
                                        className="w-4 h-4 opacity-90"
                                    />
                                    <span className="font-inter">
                                        <span className="font-light">Host:</span>{" "}
                                        <span className="font-bold">
                                            {String(hostProfile.full_name || "Host")}
                                        </span>
                                    </span>
                                </button>
                            )}
                            {isInfiniteRoom && renderInfiniteHostControl(false)}
                        </div>
                    <div className="relative z-10 flex shrink-0 items-center gap-1.5 lg:hidden">
                        {onAppearanceChange ? renderAppearanceSwitch() : (<button
                            onClick={onToggleTheme}
                            className={`grid h-8 w-8 shrink-0 place-items-center rounded-xl border ${switchTrackCls}`}
                            title="Toggle theme"
                            aria-label="Toggle theme"
                            type="button"
                        >
                            <span className="grid h-5 w-5 place-items-center rounded-full bg-white">
                                <Icon name={isLight ? "theme-sun" : "theme-moon"} theme={theme} className="h-3.5 w-3.5" />
                            </span>
                        </button>)}

                        {renderMobileMusicMute()}

                        {!isInfiniteRoom && !!hostProfile && (
                            <button
                                onClick={onOpenHostProfile}
                                className={`w-8 h-8 rounded-xl flex items-center justify-center border transition ${isLight
                                    ? "border-[#CFCFCF] bg-[#E1E3E6] hover:bg-[#E0E0E0] text-black/70"
                                    : "border-[#2B2B2B] bg-[#1B1B1B]/60 hover:bg-[#242424] text-white/85"
                                    }`}
                                title={`Host: ${String(hostProfile.full_name || "Host")}`}
                                aria-label="Host profile"
                                type="button"
                            >
                                <ParticipantsSmartIcon
                                    theme={theme}
                                    className="w-5 h-5 opacity-90"
                                />
                            </button>
                        )}
                        {isInfiniteRoom && renderInfiniteHostControl(true)}
                    </div>
                    </div>

                    {showStageBar && (
                        <div className="relative z-30 flex min-w-0 items-center gap-2 overflow-visible lg:hidden">
                            {showTimer && <RoomStageTimer theme={theme} remainingTime={remainingTime} currentStage={currentStage} compact />}
                            <div className="relative min-w-0 flex-1 overflow-visible">
                                <SessionStageBar
                                    stages={stages as any}
                                    startTime={stagebarStartTime}
                                    cycleSeconds={stagebarCycleSeconds}
                                    repeat={isInfiniteRoom}
                                    onHoverStage={onHoverStage as any}
                                    progressStyle="tick"
                                    tickEveryMs={1000}
                                    theme={theme}
                                    tooltipPlacement="bottom"
                                />
                            </div>
                            {showEditTimeline && (
                                <button type="button" onClick={onEditTimeline} aria-label="Edit timeline" title="Edit timeline"
                                    className={`grid h-8 w-8 shrink-0 place-items-center rounded-xl border ${switchTrackCls}`}>
                                    <Pencil size={14} aria-hidden="true" />
                                </button>
                            )}
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
}
