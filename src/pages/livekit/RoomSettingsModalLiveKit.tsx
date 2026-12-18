import React from "react";
import type { CameraFramingMode } from "./VideoTileLiveKit";
import { FX_BG_PRESETS } from "./backgroundPresets";
import { PreJoinDeviceSelect, PreJoinDisclosure } from "./PreJoinMenus";
import { RoomSettingsDisclosure } from "./RoomSettingsMotion";
import type { VideoQualityChoice } from "../../lib/videoQualityPreferences";
import "./room-settings-motion.css";

const SEND_VIDEO_QUALITY_OPTIONS: Array<{ value: VideoQualityChoice; label: string }> = [
    { value: "auto", label: "Auto (recommended)" },
    { value: "high", label: "High · 540p, 24 fps" },
    { value: "medium", label: "Medium · 360p, 15 fps" },
    { value: "low", label: "Low · 180p, 10 fps" },
];

const RECEIVE_VIDEO_QUALITY_OPTIONS: Array<{ value: VideoQualityChoice; label: string }> = [
    { value: "auto", label: "Auto (by room size)" },
    { value: "high", label: "High · up to 720p" },
    { value: "medium", label: "Medium · up to 360p" },
    { value: "low", label: "Low · up to 180p" },
];

const PERFORMANCE_TIPS = [
    "Room feels slow or the fan spins up? Set Others' video to Medium or Low: it downloads and decodes less.",
    "Others see you freeze or blur? Lower My camera to Medium or Low, especially on weak Wi-Fi.",
    "Background blur and virtual backgrounds use the most processing power. Turn them off on older laptops.",
    "Close other tabs and apps that use the camera, video or a lot of CPU.",
    "Keep a laptop plugged in: on battery it often slows itself down.",
    "On Wi-Fi, move closer to the router or use a cable.",
];

type RoomTheme = "dark" | "light";
type FxMode = "off" | "blur" | "bg";
type VideoTileLayoutPreset = "auto" | "one" | "two" | "three" | "four" | "five" | "six" | "strip";

type SinkAudioElement = HTMLAudioElement & {
    setSinkId?: (sinkId: string) => Promise<void>;
    srcObject?: MediaStream | null;
    // HTMLAudioElement supports the same inline-playback assignment at runtime on modern browsers,
    // but some DOM typings only expose playsInline on HTMLVideoElement. Keep it optional here
    // so hidden test audio elements do not trigger TypeScript errors.
    playsInline?: boolean;
};

function isFirefoxLike() {
    if (typeof navigator === "undefined") return false;
    return /firefox|fxios/i.test(String(navigator.userAgent || ""));
}

function normalizeBlurDraft(raw: number, firefoxSafe = false) {
    const n = Math.max(4, Math.min(30, Math.round(Number(raw || 12))));

    if (firefoxSafe) {
        if (n <= 4) return 4;
        if (n >= 30) return 30;
        return Math.max(4, Math.min(30, Math.round(n / 4) * 4));
    }

    if (n <= 4) return 4;
    if (n >= 30) return 30;
    return Math.max(4, Math.min(30, Math.round(n / 2) * 2));
}

function ToggleRow(props: {
    label: string;
    description?: string;
    checked: boolean;
    onChange: (v: boolean) => void;
    disabled?: boolean;
    isLight: boolean;
}) {
    const { label, description, checked, onChange, disabled, isLight } = props;

    return (
        <div className="flex items-start justify-between gap-4">
            <div className="min-w-0">
                <div className={`text-[13px] font-semibold ${isLight ? "text-black/85" : "text-white/90"}`}>{label}</div>
                {description ? (
                    <div className={`mt-1 text-[12px] ${isLight ? "text-black/55" : "text-white/55"}`}>{description}</div>
                ) : null}
            </div>

            <button
                type="button"
                disabled={disabled}
                onClick={() => onChange(!checked)}
                className={[
                    "relative shrink-0 w-[42px] h-[24px] rounded-full transition border disabled:opacity-50",
                    checked
                        ? isLight
                            ? "bg-[#5286F6] border-[#5286F6]"
                            : "bg-[#5286F6] border-[#5286F6]"
                        : isLight
                            ? "bg-[#F3F1F1] border-[#D8D0D0]"
                            : "bg-[#3F3F46] border-[#3F3F46]",
                ].join(" ")}
                aria-pressed={checked}
                aria-label={label}
                title={label}
            >
                <span
                    className="absolute top-[2px] left-[2px] w-[18px] h-[18px] rounded-full bg-white shadow-md transition-transform"
                    style={{
                        transform: checked ? "translateX(18px)" : "translateX(0px)",
                    }}
                />
            </button>
        </div>
    );
}

function CompactToggleTile(props: {
    label: string;
    description?: string;
    checked: boolean;
    onChange: (v: boolean) => void;
    disabled?: boolean;
    isLight: boolean;
}) {
    const { label, description, checked, onChange, disabled, isLight } = props;

    return (
        <div className={[
            "min-h-[72px] rounded-xl border p-3 flex items-start justify-between gap-3",
            isLight ? "bg-black/[0.025] border-black/[0.07]" : "bg-white/[0.035] border-white/[0.07]",
        ].join(" ")}>
            <div className="min-w-0">
                <div className={`text-[12px] font-semibold ${isLight ? "text-black/85" : "text-white/90"}`}>{label}</div>
                {description ? (
                    <div className={`mt-1 line-clamp-2 text-[10.5px] leading-4 ${isLight ? "text-black/50" : "text-white/48"}`}>{description}</div>
                ) : null}
            </div>
            <button
                type="button"
                disabled={disabled}
                onClick={() => onChange(!checked)}
                className={[
                    "relative shrink-0 w-[42px] h-[24px] rounded-full transition border disabled:opacity-50",
                    checked ? "bg-[#5286F6] border-[#5286F6]" : isLight ? "bg-[#EAE7E7] border-[#D8D0D0]" : "bg-[#3F3F46] border-[#3F3F46]",
                ].join(" ")}
                aria-pressed={checked}
                aria-label={label}
                title={label}
            >
                <span
                    className="absolute top-[2px] left-[2px] w-[18px] h-[18px] rounded-full bg-white shadow-md transition-transform"
                    style={{ transform: checked ? "translateX(18px)" : "translateX(0px)" }}
                />
            </button>
        </div>
    );
}

function SelectField(props: {
    label: string;
    value: string;
    onChange: (v: string) => void;
    options: Array<{ value: string; label: string }>;
    isLight: boolean;
}) {
    const { label, value, onChange, options, isLight } = props;
    const id = React.useId();

    return (
        <div>
            <label htmlFor={id} className={`block text-[13px] font-semibold mb-2 ${isLight ? "text-black/85" : "text-white/90"}`}>{label}</label>
            <PreJoinDeviceSelect id={id} label={label} value={value} options={options} onChange={onChange} theme={isLight ? "light" : "dark"} />
        </div>
    );
}

function SliderField(props: {
    label: string;
    description?: string;
    min: number;
    max: number;
    step?: number;
    value: number;
    onChange: (v: number) => void;
    disabled?: boolean;
    isLight: boolean;
    valueSuffix?: string;
}) {
    const { label, description, min, max, step = 1, value, onChange, disabled, isLight, valueSuffix = "" } = props;
    const id = React.useId();

    return (
        <div>
            <div className="flex items-center justify-between gap-3">
                <div>
                    <label htmlFor={id} className={`text-[13px] font-semibold ${isLight ? "text-black/85" : "text-white/90"}`}>{label}</label>
                    {description ? (
                        <div className={`mt-1 text-[12px] ${isLight ? "text-black/55" : "text-white/55"}`}>{description}</div>
                    ) : null}
                </div>
                <div className={`text-[13px] font-semibold ${isLight ? "text-black/70" : "text-white/80"}`}>
                    {value}
                    {valueSuffix}
                </div>
            </div>

            <input
                id={id}
                type="range"
                min={min}
                max={max}
                step={step}
                value={value}
                disabled={disabled}
                onChange={(e) => onChange(Number(e.target.value))}
                className="w-full mt-2"
            />
        </div>
    );
}


type RecoveryGuideKey = "quick" | "camera" | "microphone" | "speakers" | "firefox";

type RecoveryGuideContent = {
    title: string;
    eyebrow: string;
    intro: string;
    steps: string[];
    note?: string;
};

const RECOVERY_GUIDES: Record<RecoveryGuideKey, RecoveryGuideContent> = {
    quick: {
        eyebrow: "Fast recovery",
        title: "Quick rescue if audio or video feels broken",
        intro: "Use this when something worked a minute ago, then camera, mic, or speaker output suddenly stopped.",
        steps: [
            "Check the lock icon near the address bar and make sure Camera and Microphone are allowed for MySession.",
            "Choose a real camera and microphone from the dropdowns instead of leaving everything on Default.",
            "Turn camera or mic off and on once from the room controls after changing a device.",
            "Close Zoom, Google Meet, OBS, Discord, or any other app that may be using the camera or microphone.",
            "If Firefox still looks stuck, reload the room once after permissions are allowed.",
        ],
        note: "You can stay in the room while fixing devices. A failed camera or mic should not force you to leave the session.",
    },
    camera: {
        eyebrow: "Camera help",
        title: "Camera is not turning on",
        intro: "Most camera failures are permission, wrong-device, or camera-busy problems rather than a room failure.",
        steps: [
            "Click the browser lock icon and allow Camera for this site.",
            "Pick the exact camera from the Camera dropdown. Avoid Default if Firefox keeps choosing the wrong one.",
            "Close other video apps or browser tabs that may be using the same camera.",
            "Turn camera off and on again from the bottom bar after changing the selected camera.",
            "If the preview remains black, refresh devices or reload the room after permissions are allowed.",
        ],
        note: "On Firefox, permission labels may stay vague until the browser has been allowed to access the camera once.",
    },
    microphone: {
        eyebrow: "Microphone help",
        title: "Microphone is silent or not detected",
        intro: "Use the mic test to confirm whether the browser can hear you before debugging LiveKit audio.",
        steps: [
            "Click the browser lock icon and allow Microphone for this site.",
            "Pick the exact microphone from the Microphone dropdown, especially if you use Bluetooth or a headset.",
            "Start the mic test and speak. The input level should move even if other people cannot hear you yet.",
            "Try turning Noise suppression or Auto gain control off and on if your voice sounds heavily filtered.",
            "After changing the mic, toggle the room microphone off and on once.",
        ],
        note: "If you see input level in the test, your browser is receiving mic audio. Then the next step is room mic toggle / selected device sync.",
    },
    speakers: {
        eyebrow: "Speaker help",
        title: "You cannot hear other people",
        intro: "Speaker output depends on browser autoplay, selected output device, system volume, and whether the room audio was unlocked by a click.",
        steps: [
            "Click Play test sound. If you hear it, your selected output device works.",
            "Select Default speakers first, then try your headset or external speakers again.",
            "Check system volume, browser tab mute, and Bluetooth headset output mode.",
            "Click anywhere in the room, then ask someone to speak again. Some browsers require a user gesture before audio plays.",
            "If using Firefox, reload once after selecting the right output if sound routing feels stuck.",
        ],
        note: "Some browsers do not support choosing a specific output device. In that case, MySession must use the system default output.",
    },
    firefox: {
        eyebrow: "Firefox-specific",
        title: "Firefox camera / mic recovery",
        intro: "Firefox is more sensitive to one-time permissions, device labels, and stale device IDs. This guide is for laptop users on Firefox.",
        steps: [
            "Click the lock icon in the address bar and remove old blocked camera/mic permissions if needed.",
            "Allow Camera and Microphone again when Firefox asks.",
            "Choose exact devices in Settings instead of Default.",
            "Avoid changing blur/background repeatedly while debugging camera startup. First get raw camera working.",
            "If Firefox still keeps a stale device, reload the room after selecting permissions and devices.",
        ],
        note: "The safest recovery order is: permissions → exact device → camera/mic toggle → reload only if still stuck.",
    },
};

function HelpButton(props: {
    children: React.ReactNode;
    onClick: () => void;
    isLight: boolean;
    compact?: boolean;
}) {
    const { children, onClick, isLight, compact = false } = props;

    return (
        <button
            type="button"
            onClick={onClick}
            className={[
                "rounded-xl border font-semibold transition inline-flex items-center gap-1.5",
                compact ? "h-8 px-2.5 text-[11px]" : "h-9 px-3 text-[12px]",
                isLight
                    ? "bg-white hover:bg-black/5 border-black/10 text-black/75"
                    : "bg-white/5 hover:bg-white/10 border-white/10 text-white/80",
            ].join(" ")}
        >
            <span aria-hidden="true">?</span>
            <span>{children}</span>
        </button>
    );
}

function RecoveryGuideModal(props: {
    guideKey: RecoveryGuideKey | null;
    onClose: () => void;
    isLight: boolean;
}) {
    const { guideKey, onClose, isLight } = props;
    if (!guideKey) return null;

    const guide = RECOVERY_GUIDES[guideKey];
    const panelCls = isLight
        ? "bg-white text-black border-black/10"
        : "bg-[#06101f] text-white border-white/10";
    const subtleText = isLight ? "text-black/55" : "text-white/55";
    const stepCls = isLight ? "bg-white border-[#D8D0D0]" : "bg-[#27272A] border-[#3F3F46]";

    return (
        <div className="fixed inset-0 z-[1010] flex items-center justify-center px-4 py-6">
            <div className="absolute inset-0 bg-black/55" onClick={onClose} />
            <div className={`ms-room-settings-guide relative w-full max-w-[560px] rounded-3xl border shadow-2xl overflow-hidden ${panelCls}`}>
                <div className={`px-5 py-4 border-b ${isLight ? "border-[#D8D0D0]" : "border-[#3F3F46]"}`}>
                    <div className="flex items-start justify-between gap-4">
                        <div>
                            <div className={`text-[11px] font-semibold uppercase tracking-[0.14em] ${subtleText}`}>
                                {guide.eyebrow}
                            </div>
                            <div className="mt-1 text-[17px] font-semibold">{guide.title}</div>
                        </div>
                        <button
                            type="button"
                            onClick={onClose}
                            className={[
                                "w-9 h-9 rounded-2xl shrink-0 transition",
                                isLight ? "bg-black/5 hover:bg-black/10" : "bg-white/5 hover:bg-white/10",
                            ].join(" ")}
                            title="Close guide"
                        >
                            ✕
                        </button>
                    </div>
                    <div className={`mt-3 text-[13px] leading-5 ${subtleText}`}>{guide.intro}</div>
                </div>

                <div className="px-5 py-4 max-h-[70vh] overflow-y-auto">
                    <div className="flex flex-col gap-2.5">
                        {guide.steps.map((step, index) => (
                            <div key={`${guideKey}-${index}`} className={`rounded-2xl border px-3.5 py-3 ${stepCls}`}>
                                <div className="flex gap-3">
                                    <div
                                        className={[
                                            "mt-0.5 w-6 h-6 rounded-full shrink-0 flex items-center justify-center text-[12px] font-bold",
                                            isLight ? "bg-[#5286F6] text-white" : "bg-[#5286F6] text-[#0D2610]",
                                        ].join(" ")}
                                    >
                                        {index + 1}
                                    </div>
                                    <div className="text-[13px] leading-5">{step}</div>
                                </div>
                            </div>
                        ))}
                    </div>

                    {guide.note ? (
                        <div
                            className={[
                                "mt-4 rounded-2xl border px-4 py-3 text-[12px] leading-5",
                                isLight
                                    ? "bg-[#5286F6]/10 border-[#5286F6]/25 text-[#244E9E]"
                                    : "bg-[#27272A] border-[#3F3F46] text-white/80",
                            ].join(" ")}
                        >
                            {guide.note}
                        </div>
                    ) : null}
                </div>
            </div>
        </div>
    );
}

function VideoPreviewBox(props: {
    track?: {
        attach?: () => HTMLMediaElement;
        detach?: (element?: HTMLMediaElement) => void;
    } | null;
    filterCss?: string;
    isLight: boolean;
    label?: string;
    mirrored?: boolean;
    framingMode?: CameraFramingMode;
}) {
    const { track, filterCss, isLight, label = "Camera preview", mirrored = true, framingMode = "full" } = props;
    const hostRef = React.useRef<HTMLDivElement | null>(null);
    const mediaElRef = React.useRef<HTMLMediaElement | null>(null);

    React.useEffect(() => {
        const host = hostRef.current;
        if (!host) return;

        host.innerHTML = "";

        if (!track || typeof track.attach !== "function") return;

        const attached = track.attach();
        if (!attached) return;

        const media = attached as HTMLMediaElement & {
            playsInline?: boolean;
        };

        media.muted = true;
        media.autoplay = true;
        media.playsInline = true;
        media.style.width = "100%";
        media.style.height = "100%";
        media.style.objectFit = "contain";
        media.style.objectPosition = "center center";
        host.appendChild(media);
        mediaElRef.current = media;

        return () => {
            try {
                if (track && typeof track.detach === "function" && mediaElRef.current) {
                    track.detach(mediaElRef.current);
                }
            } catch { }

            if (mediaElRef.current) {
                try {
                    mediaElRef.current.pause();
                    mediaElRef.current.srcObject = null;
                    mediaElRef.current.removeAttribute("src");
                } catch { }
            }

            try {
                if (mediaElRef.current && mediaElRef.current.parentNode) {
                    mediaElRef.current.parentNode.removeChild(mediaElRef.current);
                }
            } catch { }

            mediaElRef.current = null;
        };
    }, [track]);

    React.useEffect(() => {
        const media = mediaElRef.current;
        if (!media) return;
        media.style.transform = mirrored ? "scaleX(-1)" : "scaleX(1)";
        media.style.filter = filterCss || "";
        media.style.objectFit = framingMode === "fill" ? "cover" : "contain";
        media.style.objectPosition = "center center";
    }, [track, filterCss, mirrored, framingMode]);

    return (
        <div>
            <div className={`text-[13px] font-semibold mb-3 ${isLight ? "text-black/85" : "text-white/90"}`}>
                {label}
            </div>

            <div
                className={[
                    "rounded-2xl overflow-hidden border aspect-video w-full",
                    isLight ? "border-[#D8D0D0] bg-white" : "border-[#3F3F46] bg-[#27272A]",
                ].join(" ")}
            >
                {track ? (
                    <div ref={hostRef} className="w-full h-full" />
                ) : (
                    <div
                        className={`w-full h-full flex items-center justify-center text-[12px] ${isLight ? "text-black/55" : "text-white/55"
                            }`}
                    >
                        Camera preview is not available
                    </div>
                )}
            </div>
        </div>
    );
}

function SoundTestSection(props: {
    isLight: boolean;
    sectionCls: string;
    ghostBtn: string;
    subtleText: string;
    selectedAudioInputId: string;
    selectedAudioOutputId: string;
    echoCancellationEnabled: boolean;
    noiseSuppressionEnabled: boolean;
    autoGainControlEnabled: boolean;
}) {
    const {
        isLight,
        sectionCls,
        ghostBtn,
        subtleText,
        selectedAudioInputId,
        selectedAudioOutputId,
        echoCancellationEnabled,
        noiseSuppressionEnabled,
        autoGainControlEnabled,
    } = props;

    const [speakerTesting, setSpeakerTesting] = React.useState(false);
    const [speakerTestError, setSpeakerTestError] = React.useState("");
    const [speakerTestStatus, setSpeakerTestStatus] = React.useState("");

    const [micTesting, setMicTesting] = React.useState(false);
    const [micRestarting, setMicRestarting] = React.useState(false);
    const [micLevel, setMicLevel] = React.useState(0);
    const [micTestError, setMicTestError] = React.useState("");
    const [micTestStatus, setMicTestStatus] = React.useState("");
    const [micProcessingStatus, setMicProcessingStatus] = React.useState("");

    const [micMonitorEnabled, setMicMonitorEnabled] = React.useState(true);
    const [micMonitorVolume, setMicMonitorVolume] = React.useState(70);

    const micStreamRef = React.useRef<MediaStream | null>(null);
    const micAudioContextRef = React.useRef<AudioContext | null>(null);
    const micAnalyserRef = React.useRef<AnalyserNode | null>(null);
    const micFrameRef = React.useRef<number | null>(null);

    const micMonitorGainRef = React.useRef<GainNode | null>(null);
    const micMonitorDestRef = React.useRef<MediaStreamAudioDestinationNode | null>(null);
    const micMonitorAudioElRef = React.useRef<SinkAudioElement | null>(null);
    const micMonitorSourceRef = React.useRef<MediaStreamAudioSourceNode | null>(null);

    const restartTimerRef = React.useRef<number | null>(null);
    const restartSeqRef = React.useRef(0);

    const stopMicGraph = React.useCallback((opts?: { resetUi?: boolean }) => {
        const resetUi = opts?.resetUi !== false;

        if (micFrameRef.current != null) {
            cancelAnimationFrame(micFrameRef.current);
            micFrameRef.current = null;
        }

        try {
            micAnalyserRef.current?.disconnect();
        } catch { }

        try {
            micMonitorSourceRef.current?.disconnect();
        } catch { }

        try {
            micMonitorGainRef.current?.disconnect();
        } catch { }

        try {
            if (micMonitorAudioElRef.current) {
                micMonitorAudioElRef.current.pause();
                micMonitorAudioElRef.current.srcObject = null;
                micMonitorAudioElRef.current.remove();
            }
        } catch { }

        try {
            micAudioContextRef.current?.close();
        } catch { }

        try {
            micStreamRef.current?.getTracks().forEach((t) => t.stop());
        } catch { }

        micAnalyserRef.current = null;
        micAudioContextRef.current = null;
        micStreamRef.current = null;
        micMonitorGainRef.current = null;
        micMonitorDestRef.current = null;
        micMonitorAudioElRef.current = null;
        micMonitorSourceRef.current = null;

        setMicLevel(0);

        if (resetUi) {
            setMicTesting(false);
            setMicRestarting(false);
            setMicTestStatus("");
            setMicProcessingStatus("");
        }
    }, []);

    const stopMicTest = React.useCallback(() => {
        if (restartTimerRef.current != null) {
            window.clearTimeout(restartTimerRef.current);
            restartTimerRef.current = null;
        }

        restartSeqRef.current += 1;
        stopMicGraph({ resetUi: true });
    }, [stopMicGraph]);

    React.useEffect(() => {
        return () => {
            stopMicTest();
        };
    }, [stopMicTest]);

    const createMicGraph = React.useCallback(
        async (opts?: { restart?: boolean }) => {
            const isRestart = opts?.restart === true;
            const seq = restartSeqRef.current;

            if (isRestart) {
                setMicRestarting(true);
                setMicProcessingStatus("Restarting mic test with new processing…");
            } else {
                setMicTestError("");
                setMicProcessingStatus("");
                setMicTestStatus("Requesting microphone…");
            }

            stopMicGraph({ resetUi: false });

            const stream = await navigator.mediaDevices.getUserMedia({
                audio: {
                    deviceId: selectedAudioInputId ? { exact: selectedAudioInputId } : undefined,
                    echoCancellation: echoCancellationEnabled,
                    noiseSuppression: noiseSuppressionEnabled,
                    autoGainControl: autoGainControlEnabled,
                },
                video: false,
            });

            if (seq !== restartSeqRef.current) {
                try {
                    stream.getTracks().forEach((t) => t.stop());
                } catch { }
                return;
            }

            const AudioContextCtor =
                window.AudioContext ||
                (window as typeof window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;

            if (!AudioContextCtor) {
                try {
                    stream.getTracks().forEach((t) => t.stop());
                } catch { }
                throw new Error("AudioContext is not supported in this browser.");
            }

            const ctx = new AudioContextCtor();
            const analyser = ctx.createAnalyser();
            analyser.fftSize = 2048;
            analyser.smoothingTimeConstant = 0.8;

            const source = ctx.createMediaStreamSource(stream);
            source.connect(analyser);

            micStreamRef.current = stream;
            micAudioContextRef.current = ctx;
            micAnalyserRef.current = analyser;
            micMonitorSourceRef.current = source;

            if (micMonitorEnabled) {
                const dest = ctx.createMediaStreamDestination();
                const gain = ctx.createGain();
                const initialGain = Math.max(0, Math.min(1, micMonitorVolume / 100));

                gain.gain.value = initialGain;

                source.connect(gain);
                gain.connect(dest);

                const audioEl = document.createElement("audio") as SinkAudioElement;
                audioEl.autoplay = true;
                audioEl.playsInline = true;
                audioEl.muted = false;
                audioEl.srcObject = dest.stream;
                audioEl.style.display = "none";
                document.body.appendChild(audioEl);

                if (
                    selectedAudioOutputId &&
                    selectedAudioOutputId !== "default" &&
                    typeof audioEl.setSinkId === "function"
                ) {
                    await audioEl.setSinkId(selectedAudioOutputId);
                }

                await audioEl.play().catch(() => { });

                micMonitorGainRef.current = gain;
                micMonitorDestRef.current = dest;
                micMonitorAudioElRef.current = audioEl;
            }

            const track = stream.getAudioTracks()[0];
            const settings =
                track && typeof track.getSettings === "function"
                    ? track.getSettings()
                    : null;

            const data = new Uint8Array(analyser.fftSize);

            const tick = () => {
                if (!micAnalyserRef.current) return;

                micAnalyserRef.current.getByteTimeDomainData(data);

                let sumSquares = 0;
                for (let i = 0; i < data.length; i += 1) {
                    const normalized = (data[i] - 128) / 128;
                    sumSquares += normalized * normalized;
                }

                const rms = Math.sqrt(sumSquares / data.length);
                const boosted = Math.min(100, Math.max(0, Math.round(rms * 260)));
                setMicLevel(boosted);
                micFrameRef.current = requestAnimationFrame(tick);
            };

            setMicTesting(true);
            setMicRestarting(false);
            setMicTestError("");
            setMicTestStatus(
                micMonitorEnabled
                    ? "Speak now. You should see the level and hear your own voice."
                    : "Speak now and watch the level."
            );

            setMicProcessingStatus(
                settings
                    ? `Active test stream: echo ${settings.echoCancellation ? "on" : "off"}, noise ${settings.noiseSuppression ? "on" : "off"}, gain ${settings.autoGainControl ? "on" : "off"}`
                    : "Mic test stream started with current processing settings."
            );

            tick();
        },
        [
            autoGainControlEnabled,
            echoCancellationEnabled,
            noiseSuppressionEnabled,
            selectedAudioInputId,
            selectedAudioOutputId,
            micMonitorEnabled,
            micMonitorVolume,
            stopMicGraph,
        ]
    );

    const restartMicTestWithNewProcessing = React.useCallback(
        (reason = "processing-change") => {
            if (!micTesting && !micStreamRef.current) return;

            if (restartTimerRef.current != null) {
                window.clearTimeout(restartTimerRef.current);
            }

            setMicRestarting(true);
            setMicProcessingStatus("Re-applying mic processing…");

            restartTimerRef.current = window.setTimeout(() => {
                restartTimerRef.current = null;
                restartSeqRef.current += 1;

                void createMicGraph({ restart: true }).catch((err) => {
                    const message = err instanceof Error ? err.message : "Could not restart microphone test.";
                    console.warn("[RoomSettingsModalLiveKit] mic test restart failed", reason, err);
                    setMicTestError(message);
                    setMicRestarting(false);
                    setMicProcessingStatus(`Could not re-apply processing: ${message}`);
                });
            }, 80);
        },
        [createMicGraph, micTesting]
    );

    React.useEffect(() => {
        if (!micTesting || !micStreamRef.current) return;

        restartMicTestWithNewProcessing("processing-props-changed");
    }, [
        echoCancellationEnabled,
        noiseSuppressionEnabled,
        autoGainControlEnabled,
        restartMicTestWithNewProcessing,
        micTesting,
    ]);

    React.useEffect(() => {
        const gain = micMonitorGainRef.current;
        if (!gain) return;

        const next = micMonitorEnabled ? Math.max(0, Math.min(1, micMonitorVolume / 100)) : 0;

        try {
            if (micAudioContextRef.current) {
                gain.gain.setTargetAtTime(next, micAudioContextRef.current.currentTime, 0.015);
            } else {
                gain.gain.value = next;
            }
        } catch { }
    }, [micMonitorEnabled, micMonitorVolume]);

    React.useEffect(() => {
        const audioEl = micMonitorAudioElRef.current;
        if (!audioEl) return;

        if (
            selectedAudioOutputId &&
            selectedAudioOutputId !== "default" &&
            typeof audioEl.setSinkId === "function"
        ) {
            audioEl.setSinkId(selectedAudioOutputId).catch(() => { });
        }
    }, [selectedAudioOutputId]);

    const startMicTest = React.useCallback(async () => {
        try {
            restartSeqRef.current += 1;
            await createMicGraph({ restart: false });
        } catch (err) {
            const message = err instanceof Error ? err.message : "Could not start microphone test.";
            setMicTestError(message);
            setMicTesting(false);
            setMicRestarting(false);
            setMicLevel(0);
            setMicTestStatus("");
            setMicProcessingStatus("");
        }
    }, [createMicGraph]);

    const playSpeakerTest = React.useCallback(async () => {
        let ctx: AudioContext | null = null;
        let streamDest: MediaStreamAudioDestinationNode | null = null;
        let oscillator: OscillatorNode | null = null;
        let gain: GainNode | null = null;
        let audioEl: SinkAudioElement | null = null;
        let cleanupTimer: number | null = null;

        const cleanup = async () => {
            if (cleanupTimer != null) {
                window.clearTimeout(cleanupTimer);
                cleanupTimer = null;
            }

            try {
                oscillator?.stop();
            } catch { }

            try {
                oscillator?.disconnect();
            } catch { }

            try {
                gain?.disconnect();
            } catch { }

            try {
                if (audioEl) {
                    audioEl.pause();
                    audioEl.srcObject = null;
                    audioEl.remove();
                }
            } catch { }

            try {
                await ctx?.close();
            } catch { }
        };

        try {
            setSpeakerTesting(true);
            setSpeakerTestError("");
            setSpeakerTestStatus("Playing test sound…");

            const AudioContextCtor =
                window.AudioContext || (window as typeof window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;

            if (!AudioContextCtor) {
                throw new Error("AudioContext is not supported in this browser.");
            }

            ctx = new AudioContextCtor();
            streamDest = ctx.createMediaStreamDestination();
            oscillator = ctx.createOscillator();
            gain = ctx.createGain();

            oscillator.type = "sine";
            oscillator.frequency.value = 880;

            const now = ctx.currentTime;
            gain.gain.setValueAtTime(0.0001, now);
            gain.gain.exponentialRampToValueAtTime(0.16, now + 0.03);
            gain.gain.exponentialRampToValueAtTime(0.0001, now + 1.0);

            oscillator.connect(gain);
            gain.connect(streamDest);

            audioEl = document.createElement("audio") as SinkAudioElement;
            audioEl.autoplay = true;
            audioEl.playsInline = true;
            audioEl.muted = false;
            audioEl.srcObject = streamDest.stream;
            audioEl.style.display = "none";
            document.body.appendChild(audioEl);

            if (
                selectedAudioOutputId &&
                selectedAudioOutputId !== "default" &&
                typeof audioEl.setSinkId === "function"
            ) {
                await audioEl.setSinkId(selectedAudioOutputId);
            }

            await audioEl.play();

            oscillator.start(now);
            oscillator.stop(now + 1.05);

            cleanupTimer = window.setTimeout(() => {
                void cleanup();
                setSpeakerTesting(false);
                setSpeakerTestStatus("Done.");
            }, 1200);
        } catch (err) {
            await cleanup();
            const message = err instanceof Error ? err.message : "Could not play test sound.";
            setSpeakerTestError(message);
            setSpeakerTesting(false);
            setSpeakerTestStatus("");
        }
    }, [selectedAudioOutputId]);

    const meterGradient = isLight
        ? "linear-gradient(90deg, #22c55e 0%, #84cc16 45%, #eab308 75%, #f97316 88%, #ef4444 100%)"
        : "linear-gradient(90deg, #34d399 0%, #a3e635 45%, #facc15 75%, #fb923c 88%, #f87171 100%)";

    return (
        <div className={`rounded-2xl p-4 ${sectionCls}`}>
            <div className="text-[13px] font-semibold mb-4">Sound test</div>

            <div className="flex flex-col gap-5">
                <div>
                    <div className={`text-[13px] font-semibold ${isLight ? "text-black/85" : "text-white/90"}`}>
                        Test speakers / output
                    </div>
                    <div className={`mt-1 text-[12px] ${subtleText}`}>
                        Plays a short test tone through the currently selected output device when the browser allows it.
                    </div>

                    <div className="mt-3 flex flex-wrap items-center gap-2">
                        <button
                            type="button"
                            onClick={() => void playSpeakerTest()}
                            disabled={speakerTesting}
                            className={`h-10 px-4 rounded-xl text-[13px] font-semibold ${ghostBtn} disabled:opacity-60`}
                        >
                            {speakerTesting ? "Playing…" : "Play test sound"}
                        </button>
                    </div>

                    {speakerTestStatus ? (
                        <div className={`mt-2 text-[12px] ${subtleText}`}>{speakerTestStatus}</div>
                    ) : null}

                    {speakerTestError ? (
                        <div className="mt-2 text-[12px] text-red-500 break-words">{speakerTestError}</div>
                    ) : null}
                </div>

                <div className="border-t border-[#3F3F46] pt-5">
                    <div className={`text-[13px] font-semibold ${isLight ? "text-black/85" : "text-white/90"}`}>
                        Test microphone
                    </div>
                    <div className={`mt-1 text-[12px] ${subtleText}`}>
                        Uses your selected microphone. Processing changes restart the test stream automatically while the test is running.
                    </div>

                    <div className="mt-4 flex flex-col gap-4">
                        <ToggleRow
                            label="Hear my voice while testing"
                            description="Routes your microphone back to your selected speakers while the mic test is running. Headphones are recommended to avoid feedback."
                            checked={micMonitorEnabled}
                            onChange={setMicMonitorEnabled}
                            isLight={isLight}
                        />

                        <SliderField
                            label="Monitor volume"
                            description="How loud your own monitored voice plays back during the mic test."
                            min={0}
                            max={100}
                            step={1}
                            value={micMonitorVolume}
                            onChange={setMicMonitorVolume}
                            disabled={!micMonitorEnabled}
                            isLight={isLight}
                            valueSuffix="%"
                        />
                    </div>

                    <div className="mt-3 flex flex-wrap items-center gap-2">
                        {!micTesting ? (
                            <button
                                type="button"
                                onClick={() => void startMicTest()}
                                className={`h-10 px-4 rounded-xl text-[13px] font-semibold ${ghostBtn}`}
                            >
                                Start mic test
                            </button>
                        ) : (
                            <button
                                type="button"
                                onClick={stopMicTest}
                                className={`h-10 px-4 rounded-xl text-[13px] font-semibold ${ghostBtn}`}
                            >
                                Stop mic test
                            </button>
                        )}

                        {micRestarting ? (
                            <div className={`text-[12px] ${subtleText}`}>Restarting…</div>
                        ) : null}
                    </div>

                    <div className="mt-4">
                        <div
                            className={[
                                "h-3 rounded-full overflow-hidden border",
                                isLight ? "bg-[#F3F1F1] border-[#D8D0D0]" : "bg-[#27272A] border-[#3F3F46]",
                            ].join(" ")}
                        >
                            <div
                                className="h-full rounded-full transition-[width] duration-100"
                                style={{
                                    width: `${Math.max(2, micLevel)}%`,
                                    background: meterGradient,
                                }}
                            />
                        </div>

                        <div className={`mt-2 text-[12px] ${subtleText}`}>
                            Input level: <span className="font-semibold">{micLevel}%</span>
                        </div>

                        {micTestStatus ? (
                            <div className={`mt-2 text-[12px] ${subtleText}`}>{micTestStatus}</div>
                        ) : null}

                        {micProcessingStatus ? (
                            <div className={`mt-2 text-[12px] ${subtleText}`}>{micProcessingStatus}</div>
                        ) : null}

                        {micTestError ? (
                            <div className="mt-2 text-[12px] text-red-500 break-words">{micTestError}</div>
                        ) : null}
                    </div>
                </div>
            </div>
        </div>
    );
}

export function RoomSettingsModalLiveKit({
    open,
    theme,
    sidePanelTheme = "light",
    onChangeSidePanelTheme,
    snowfall,
    mode,
    blurStrength,
    onBlurStrengthChange,
    bgImageUrl,
    onSetBgImageUrl,
    defaultRemoteVolumePct,
    onDefaultRemoteVolumePctChange,
    onResetAllParticipantVolumes,
    onApplyMode,
    onClose,
    fxError,
    fxApplying,
    fxStatusText,
    previewTrack,
    previewVideoFilterCss,
    previewMirrored,
    onTogglePreviewMirrored,
    cameraFramingMode,
    onChangeCameraFramingMode,
    onUploadBg,
    onResetBg,

    sendVideoQuality = "auto",
    receiveVideoQuality = "auto",
    onChangeSendVideoQuality,
    onChangeReceiveVideoQuality,

    videoTileLayoutPreset = "auto",
    videoTileLayoutColumns = 0,
    videoTileLayoutRows = 0,
    onChangeVideoTileLayoutPreset,
    onChangeVideoTileLayoutColumns,
    onChangeVideoTileLayoutRows,
    showMobileLayoutSwitcher = true,
    onChangeShowMobileLayoutSwitcher,
    voiceUiHotkey = "Alt+V",
    onChangeVoiceUiHotkey,
    showHostRoomPolicies = false,
    cameraRequired = false,
    screenShareRequired = false,
    cameraOrScreenShareRequired = false,
    publicChatDisabled = false,
    onChangeCameraRequired,
    onChangeScreenShareRequired,
    onChangeCameraOrScreenShareRequired,
    onChangePublicChatDisabled,

    devices,
    selectedAudioInputId,
    selectedVideoInputId,
    selectedAudioOutputId,
    onChangeAudioInput,
    onChangeVideoInput,
    onChangeAudioOutput,

    echoCancellationEnabled,
    noiseSuppressionEnabled,
    autoGainControlEnabled,
    onChangeEchoCancellation,
    onChangeNoiseSuppression,
    onChangeAutoGainControl,

    joinSoundEnabled,
    onChangeJoinSoundEnabled,
    leaveSoundEnabled,
    onChangeLeaveSoundEnabled,
    stageSoundsEnabled,
    onChangeStageSoundsEnabled,
    stageSoundsVolume,
    onChangeStageSoundsVolume,
    colorCorrectionEnabled,
    brightness,
    contrast,
    saturate,
    onToggleColorCorrection,
    onChangeBrightness,
    onChangeContrast,
    onChangeSaturate,

    hideBackgroundFx = false,
}: {
    open: boolean;
    theme: RoomTheme;
    sidePanelTheme?: RoomTheme;
    snowfall?: { enabled: boolean; onChange: (enabled: boolean) => void };
    onChangeSidePanelTheme?: (theme: RoomTheme) => void;
    mode: FxMode;
    blurStrength: number;
    onBlurStrengthChange: (v: number) => void;
    bgImageUrl: string;
    onSetBgImageUrl: (url: string) => void;

    defaultRemoteVolumePct: number;
    onDefaultRemoteVolumePctChange: (value: number) => void;
    onResetAllParticipantVolumes: () => void;

    onApplyMode: (m: FxMode, backgroundUrl?: string) => void | Promise<void>;
    onClose: () => void;
    fxError: string;
    fxApplying: boolean;
    fxStatusText: string;
    previewTrack?: {
        attach?: () => HTMLMediaElement;
        detach?: (element?: HTMLMediaElement) => void;
    } | null;
    previewVideoFilterCss?: string;
    previewMirrored: boolean;
    onTogglePreviewMirrored: (v: boolean) => void;
    cameraFramingMode: CameraFramingMode;
    onChangeCameraFramingMode: (mode: CameraFramingMode) => void;
    onUploadBg: (file: File) => void;
    onResetBg: () => void;

    sendVideoQuality?: VideoQualityChoice;
    receiveVideoQuality?: VideoQualityChoice;
    onChangeSendVideoQuality?: (v: VideoQualityChoice) => void;
    onChangeReceiveVideoQuality?: (v: VideoQualityChoice) => void;

    videoTileLayoutPreset?: VideoTileLayoutPreset;
    videoTileLayoutColumns?: number;
    videoTileLayoutRows?: number;
    onChangeVideoTileLayoutPreset?: (v: VideoTileLayoutPreset) => void;
    onChangeVideoTileLayoutColumns?: (v: number) => void;
    onChangeVideoTileLayoutRows?: (v: number) => void;
    showMobileLayoutSwitcher?: boolean;
    onChangeShowMobileLayoutSwitcher?: (v: boolean) => void;
    voiceUiHotkey?: string;
    onChangeVoiceUiHotkey?: (value: string) => void;
    showHostRoomPolicies?: boolean;
    cameraRequired?: boolean;
    screenShareRequired?: boolean;
    cameraOrScreenShareRequired?: boolean;
    publicChatDisabled?: boolean;
    onChangeCameraRequired?: (value: boolean) => void;
    onChangeScreenShareRequired?: (value: boolean) => void;
    onChangeCameraOrScreenShareRequired?: (value: boolean) => void;
    onChangePublicChatDisabled?: (value: boolean) => void;


    devices: {
        videoInputs: MediaDeviceInfo[];
        audioInputs: MediaDeviceInfo[];
        audioOutputs: MediaDeviceInfo[];
    };
    selectedAudioInputId: string;
    selectedVideoInputId: string;
    selectedAudioOutputId: string;
    onChangeAudioInput: (v: string) => void | Promise<void>;
    onChangeVideoInput: (v: string) => void | Promise<void>;
    onChangeAudioOutput: (v: string) => void;

    echoCancellationEnabled: boolean;
    noiseSuppressionEnabled: boolean;
    autoGainControlEnabled: boolean;
    onChangeEchoCancellation: (v: boolean) => void | Promise<void>;
    onChangeNoiseSuppression: (v: boolean) => void | Promise<void>;
    onChangeAutoGainControl: (v: boolean) => void | Promise<void>;

    joinSoundEnabled: boolean;
    onChangeJoinSoundEnabled: (v: boolean) => void;
    leaveSoundEnabled: boolean;
    onChangeLeaveSoundEnabled: (v: boolean) => void;
    stageSoundsEnabled: boolean;
    onChangeStageSoundsEnabled: (v: boolean) => void;
    stageSoundsVolume: number;
    onChangeStageSoundsVolume: (v: number) => void;
    colorCorrectionEnabled: boolean;
    brightness: number;
    contrast: number;
    saturate: number;
    onToggleColorCorrection: (v: boolean) => void;
    onChangeBrightness: (v: number) => void;
    onChangeContrast: (v: number) => void;
    onChangeSaturate: (v: number) => void;

    hideBackgroundFx?: boolean;
}) {
    const isLight = theme === "light";
    const firefoxSafeUi = React.useMemo(() => isFirefoxLike(), []);

    const isDesktopFx =
        typeof window === "undefined" || !window.matchMedia
            ? true
            : window.matchMedia("(min-width: 1024px)").matches;

    const disableFxControls = hideBackgroundFx;

    const [blurDraft, setBlurDraft] = React.useState(() =>
        normalizeBlurDraft(blurStrength, firefoxSafeUi)
    );
    const [localFxApplying, setLocalFxApplying] = React.useState(false);
    const [recoveryGuideOpen, setRecoveryGuideOpen] = React.useState<RecoveryGuideKey | null>(null);
    const applyModeInFlightRef = React.useRef(false);
    const pendingApplyRef = React.useRef<{ mode: FxMode; reason: string; backgroundUrl?: string } | null>(null);
    const blurApplyTimerRef = React.useRef<number | null>(null);

    const effectiveFxApplying = !!fxApplying || localFxApplying;

    React.useEffect(() => {
        setBlurDraft(normalizeBlurDraft(blurStrength, firefoxSafeUi));
    }, [blurStrength, firefoxSafeUi]);

    React.useEffect(() => {
        return () => {
            if (blurApplyTimerRef.current != null) {
                window.clearTimeout(blurApplyTimerRef.current);
                blurApplyTimerRef.current = null;
            }
        };
    }, []);

    const safeApplyMode = React.useCallback(
        async (nextMode: FxMode, reason = "", backgroundUrl?: string) => {
            if (disableFxControls && nextMode !== "off") return;

            if (applyModeInFlightRef.current) {
                pendingApplyRef.current = { mode: nextMode, reason, backgroundUrl };
                return;
            }

            applyModeInFlightRef.current = true;
            setLocalFxApplying(true);

            try {
                await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
                await onApplyMode(nextMode, backgroundUrl);
            } catch {
                // Parent owns fxError/fxStatusText.
            } finally {
                applyModeInFlightRef.current = false;
                setLocalFxApplying(false);

                const pending = pendingApplyRef.current;
                pendingApplyRef.current = null;

                if (pending) {
                    window.setTimeout(() => {
                        void safeApplyMode(pending.mode, pending.reason, pending.backgroundUrl);
                    }, firefoxSafeUi ? 180 : 60);
                }
            }
        },
        [disableFxControls, onApplyMode, firefoxSafeUi]
    );

    const scheduleBlurChange = React.useCallback(
        (raw: number) => {
            const next = normalizeBlurDraft(raw, firefoxSafeUi);
            setBlurDraft(next);
            onBlurStrengthChange(next);

            if (blurApplyTimerRef.current != null) {
                window.clearTimeout(blurApplyTimerRef.current);
            }

            if (disableFxControls || mode !== "blur") return;

            blurApplyTimerRef.current = window.setTimeout(() => {
                blurApplyTimerRef.current = null;
                void safeApplyMode("blur", "blur-slider");
            }, firefoxSafeUi ? 700 : 300);
        },
        [disableFxControls, firefoxSafeUi, mode, onBlurStrengthChange, safeApplyMode]
    );

    const [previewOpen, setPreviewOpen] = React.useState(false);
    const [soundTestOpen, setSoundTestOpen] = React.useState(false);

    const scrollToSection = React.useCallback((id: string) => {
        const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        document.getElementById(id)?.scrollIntoView({ behavior: reducedMotion ? "auto" : "smooth", block: "start" });
    }, []);

    if (!open) return null;

    const isCustomBackground = !!bgImageUrl && !FX_BG_PRESETS.some((p) => p.url === bgImageUrl);

    const overlay =
        "fixed inset-0 z-[1001] flex items-stretch sm:items-center justify-center " +
        "px-0 sm:px-3 py-0 sm:py-4 pb-[env(safe-area-inset-bottom)] pt-[env(safe-area-inset-top)]";

    const backdrop = "absolute inset-0 bg-black/60";

    const card = [
        "relative w-full sm:max-w-[1100px] rounded-none sm:rounded-3xl shadow-2xl overflow-hidden",
        "max-h-[100dvh] sm:max-h-[92vh] flex flex-col",
        isLight ? "bg-[#F5F5F5] text-black border border-[#D8D0D0]" : "bg-[#18181B] text-white border border-[#3F3F46]",
    ].join(" ");

    const sectionCls = isLight ? "bg-white border border-[#D8D0D0]" : "bg-[#27272A] border border-[#3F3F46]";
    const ghostBtn = isLight ? "border border-[#D8D0D0] bg-[#F3F1F1] hover:bg-[#ECEAEA] text-black/80" : "border border-[#3F3F46] bg-[#3F3F46] hover:bg-[#52525B] text-white/85";
    const activeBtn = isLight ? "bg-[#1F1F1F] text-white" : "bg-white text-[#18181B]";
    const subtleText = isLight ? "text-black/55" : "text-white/55";

    const audioInputOptions = [
        { value: "", label: devices.audioInputs?.length ? "Default microphone" : "No microphones found" },
        ...(devices.audioInputs || []).map((d, idx) => ({
            value: d.deviceId,
            label: d.label || `Microphone ${idx + 1}`,
        })),
    ];

    const videoInputOptions = [
        { value: "", label: devices.videoInputs?.length ? "Default camera" : "No cameras found" },
        ...(devices.videoInputs || []).map((d, idx) => ({
            value: d.deviceId,
            label: d.label || `Camera ${idx + 1}`,
        })),
    ];

    const audioOutputOptions = [
        { value: "default", label: "Default speakers" },
        ...(devices.audioOutputs || []).map((d, idx) => ({
            value: d.deviceId,
            label: d.label || `Output ${idx + 1}`,
        })),
    ];

    const layoutPresetOptions: Array<{ value: string; label: string }> = [
        { value: "auto", label: "Auto — MySession decides" },
        { value: "one", label: "1 column" },
        { value: "two", label: "2 columns" },
        { value: "three", label: "3 columns" },
        { value: "four", label: "4 columns" },
        { value: "five", label: "5 columns" },
        { value: "six", label: "6 columns" },
        { value: "strip", label: "Horizontal strip / swipe" },
    ];

    const layoutCountOptions: Array<{ value: string; label: string }> = [
        { value: "0", label: "Auto" },
        { value: "1", label: "1" },
        { value: "2", label: "2" },
        { value: "3", label: "3" },
        { value: "4", label: "4" },
        { value: "5", label: "5" },
        { value: "6", label: "6" },
    ];

    const effectivePreviewFilterCss = colorCorrectionEnabled ? (previewVideoFilterCss || "") : "";

    return (
        <div className={`ms-room-settings ${overlay}`} data-theme={theme} style={{ colorScheme: theme }} role="dialog" aria-modal="true" aria-labelledby="room-settings-title">
            <div className={backdrop} onClick={onClose} />

            <div className={`ms-room-settings-card ${card.replace("sm:max-w-[1100px]", "sm:max-w-[1180px]")}`}>
                <div data-prejoin-header className={[
                    "sticky top-0 z-20 h-[68px] shrink-0 border-b px-4 sm:px-5",
                    isLight ? "border-[#D8D0D0] bg-[#F5F5F5]/95" : "border-[#3F3F46] bg-[#18181B]/95",
                    "backdrop-blur-xl",
                ].join(" ")}>
                    <div className="h-full flex items-center justify-between gap-3">
                        <div className="flex min-w-0 items-center gap-3">
                            <div className={[
                                "h-9 w-9 shrink-0 rounded-xl border flex items-center justify-center",
                                isLight ? "bg-white border-black/10" : "bg-white/[0.055] border-white/10",
                            ].join(" ")}>
                                <img
                                    src={isLight ? "/icons/settings-light.svg" : "/icons/settings-dark.svg"}
                                    alt=""
                                    className="h-[18px] w-[18px]"
                                />
                            </div>
                            <div className="min-w-0">
                                <div id="room-settings-title" className="text-[14px] font-semibold">Room settings</div>
                                <div className={`mt-0.5 truncate text-[11px] ${subtleText}`}>
                                    Room preferences · changes apply immediately
                                </div>
                            </div>
                            <span className={[
                                "hidden sm:inline-flex h-6 items-center rounded-full px-2 text-[10px] font-semibold",
                                isLight ? "bg-emerald-50 text-emerald-700" : "bg-emerald-400/10 text-emerald-300",
                            ].join(" ")}>
                                Saved automatically
                            </span>
                        </div>

                        <div className="flex items-center gap-2">
                            <button
                                type="button"
                                onClick={() => {
                                    onChangeVideoTileLayoutPreset?.("auto");
                                    onChangeVideoTileLayoutColumns?.(0);
                                    onChangeVideoTileLayoutRows?.(0);
                                    onDefaultRemoteVolumePctChange(100);
                                    onChangeStageSoundsVolume(100);
                                    onToggleColorCorrection(false);
                                    onChangeBrightness(100);
                                    onChangeContrast(100);
                                    onChangeSaturate(100);
                                    setBlurDraft(normalizeBlurDraft(12, firefoxSafeUi));
                                    onBlurStrengthChange(normalizeBlurDraft(12, firefoxSafeUi));
                                    void safeApplyMode("off", "reset");
                                    onResetBg();
                                }}
                                className={`hidden sm:inline-flex h-9 items-center rounded-xl px-3 text-[11px] font-semibold ${ghostBtn}`}
                            >
                                Reset
                            </button>
                            <button
                                onClick={onClose}
                                className="h-9 rounded-xl bg-[#5286F6] px-4 text-[11px] font-bold text-[#112314] hover:brightness-95"
                                type="button"
                            >
                                Done
                            </button>
                            <button
                                onClick={onClose}
                                className={`h-9 w-9 rounded-xl sm:hidden ${ghostBtn}`}
                                type="button"
                                title="Close"
                            >
                                ✕
                            </button>
                        </div>
                    </div>
                </div>

                <div className="min-h-0 flex flex-1">
                    <aside className={[
                        "hidden lg:flex w-[174px] shrink-0 flex-col border-r px-2.5 py-3",
                        isLight ? "border-[#D8D0D0] bg-black/[0.018]" : "border-[#3F3F46] bg-black/10",
                    ].join(" ")}>
                        <div className={`px-2 pb-2 text-[9px] font-semibold uppercase tracking-[0.14em] ${subtleText}`}>
                            Preferences
                        </div>

                        {[
                            ["appearance", "Appearance", "/icons/room-settings/graphic-design.svg", false],
                            ["host-controls", "Host controls", "/icons/room-settings/setting.svg", false],
                            ["video-layout", "Video layout", "/icons/room-settings/layout.svg", false],
                            ["video-quality", "Video quality", "/icons/room-settings/setting.svg", false],
                            ["shortcuts", "Shortcuts", "/icons/room-settings/command.svg", false],
                            ["audio-devices", "Audio & devices", "/icons/room-settings/volume.svg", false],
                            ["camera-effects", "Camera & effects", isLight ? "/icons/camera-on-light.svg" : "/icons/camera-on-dark.svg", true],
                        ].map(([id, label, icon, nativeIcon]) => (
                            <button
                                key={String(id)}
                                type="button"
                                onClick={() => scrollToSection(String(id))}
                                className={[
                                    "mb-1 flex h-9 items-center gap-2.5 rounded-lg px-2.5 text-left text-[11px] font-medium transition",
                                    isLight ? "text-black/65 hover:bg-black/[0.05] hover:text-black" : "text-white/62 hover:bg-white/[0.07] hover:text-white",
                                ].join(" ")}
                            >
                                <img
                                    src={String(icon)}
                                    alt=""
                                    className="h-3.5 w-3.5 shrink-0 opacity-75"
                                    style={nativeIcon ? undefined : { filter: isLight ? "none" : "invert(1)" }}
                                />
                                <span>{String(label)}</span>
                            </button>
                        ))}

                        <div className={`mt-auto px-2 py-2 text-[9px] leading-4 ${subtleText}`}>
                            Choose a section to jump through room preferences.
                        </div>
                    </aside>

                    <div className="ms-room-settings-scrollbar custom-scrollbar min-w-0 flex-1 overflow-y-auto overscroll-contain px-3 py-3 sm:px-4 sm:py-4">
                        <div className="ms-room-settings-content mx-auto max-w-[920px] space-y-4">
                            <section id="appearance" className="scroll-mt-4">
                                <div className={`rounded-2xl p-3.5 ${sectionCls}`}>
                                    <div className="mb-3 flex items-center justify-between">
                                        <div>
                                            <div className="text-[12px] font-semibold">Appearance</div>
                                            <div className={`mt-0.5 text-[10.5px] ${subtleText}`}>Customize how the room looks on this browser.</div>
                                        </div>
                                    </div>
                                    {onChangeSidePanelTheme ? (
                                        <CompactToggleTile
                                            label="Dark side panels"
                                            description="Use dark colors for People, Chat, Tasks and Music."
                                            checked={sidePanelTheme === "dark"}
                                            onChange={(enabled) => onChangeSidePanelTheme?.(enabled ? "dark" : "light")}
                                            isLight={isLight}
                                        />
                                    ) : null}
                                    {snowfall && (
                                        <div className={onChangeSidePanelTheme ? "mt-2" : undefined}>
                                            <CompactToggleTile
                                                label="Show snowfall"
                                                description="Show falling snow in the room."
                                                checked={snowfall.enabled}
                                                onChange={snowfall.onChange}
                                                isLight={isLight}
                                            />
                                        </div>
                                    )}
                                </div>
                            </section>

                            {showHostRoomPolicies ? (
                                <section id="host-controls" className="scroll-mt-4">
                                    <div className={`rounded-2xl p-3.5 ${sectionCls}`}>
                                        <div className="mb-3">
                                            <div className="text-[12px] font-semibold">Host room policies</div>
                                            <div className={`mt-0.5 text-[10.5px] ${subtleText}`}>Participation rules for this room.</div>
                                        </div>
                                        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                                            <CompactToggleTile
                                                label="Cameras required"
                                                description="Two reminders, then disconnect if camera stays off."
                                                checked={cameraRequired}
                                                onChange={(value) => onChangeCameraRequired?.(value)}
                                                isLight={isLight}
                                            />
                                            <CompactToggleTile
                                                label="Screen share required"
                                                description="Two reminders, then disconnect if sharing stays off."
                                                checked={screenShareRequired}
                                                onChange={(value) => onChangeScreenShareRequired?.(value)}
                                                isLight={isLight}
                                            />
                                            <CompactToggleTile
                                                label="Camera or screen required"
                                                description="Either camera or screen share satisfies the policy."
                                                checked={cameraOrScreenShareRequired}
                                                onChange={(value) => onChangeCameraOrScreenShareRequired?.(value)}
                                                isLight={isLight}
                                            />
                                            <CompactToggleTile
                                                label="Disable public chat"
                                                description="Keep private participant-to-host messages available."
                                                checked={publicChatDisabled}
                                                onChange={(value) => onChangePublicChatDisabled?.(value)}
                                                isLight={isLight}
                                            />

                                        </div>
                                    </div>
                                </section>
                            ) : null}

                            <section id="video-layout" className="scroll-mt-4">
                                <div className={`rounded-2xl p-3.5 ${sectionCls}`}>
                                    <div className="mb-3 flex items-start justify-between gap-3">
                                        <div>
                                            <div className="text-[12px] font-semibold">Video tile layout</div>
                                            <div className={`mt-0.5 text-[10.5px] ${subtleText}`}>Override the room grid only when you need to.</div>
                                        </div>
                                        <button
                                            type="button"
                                            onClick={() => {
                                                onChangeVideoTileLayoutPreset?.("auto");
                                                onChangeVideoTileLayoutColumns?.(0);
                                                onChangeVideoTileLayoutRows?.(0);
                                            }}
                                            className={`h-8 shrink-0 rounded-lg px-2.5 text-[10px] font-semibold ${ghostBtn}`}
                                        >
                                            Reset
                                        </button>
                                    </div>
                                    <div className="grid grid-cols-1 gap-2.5 md:grid-cols-3">
                                        <SelectField
                                            label="Layout preset"
                                            value={videoTileLayoutPreset}
                                            onChange={(v) => onChangeVideoTileLayoutPreset?.(v as VideoTileLayoutPreset)}
                                            options={layoutPresetOptions}
                                            isLight={isLight}
                                        />
                                        <SelectField
                                            label="People columns"
                                            value={String(videoTileLayoutColumns || 0)}
                                            onChange={(v) => onChangeVideoTileLayoutColumns?.(Number(v) || 0)}
                                            options={layoutCountOptions}
                                            isLight={isLight}
                                        />
                                        <SelectField
                                            label="Focus rows"
                                            value={String(videoTileLayoutRows || 0)}
                                            onChange={(v) => onChangeVideoTileLayoutRows?.(Number(v) || 0)}
                                            options={layoutCountOptions}
                                            isLight={isLight}
                                        />
                                    </div>
                                    <div className="mt-3">
                                        <CompactToggleTile
                                            label="Show mobile layout switcher"
                                            description="Show Auto / 1 / 2 layout buttons on phones and tablets."
                                            checked={showMobileLayoutSwitcher}
                                            onChange={(v) => onChangeShowMobileLayoutSwitcher?.(v)}
                                            isLight={isLight}
                                        />
                                    </div>
                                </div>
                            </section>

                            <section id="video-quality" className="scroll-mt-4">
                                <div className={`rounded-2xl p-3.5 ${sectionCls}`}>
                                    <div className="mb-3 flex items-start justify-between gap-3">
                                        <div>
                                            <div className="text-[12px] font-semibold">Video quality</div>
                                            <div className={`mt-0.5 text-[10.5px] ${subtleText}`}>Only on this device. Auto keeps the room's usual quality.</div>
                                        </div>
                                        <button
                                            type="button"
                                            onClick={() => {
                                                onChangeSendVideoQuality?.("auto");
                                                onChangeReceiveVideoQuality?.("auto");
                                            }}
                                            className={`h-8 shrink-0 rounded-lg px-2.5 text-[10px] font-semibold ${ghostBtn}`}
                                        >
                                            Reset
                                        </button>
                                    </div>
                                    <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
                                        <div>
                                            <SelectField
                                                label="My camera"
                                                value={sendVideoQuality}
                                                onChange={(v) => onChangeSendVideoQuality?.(v as VideoQualityChoice)}
                                                options={SEND_VIDEO_QUALITY_OPTIONS}
                                                isLight={isLight}
                                            />
                                            <div className={`mt-1.5 text-[10.5px] leading-4 ${subtleText}`}>What others receive from you.</div>
                                        </div>
                                        <div>
                                            <SelectField
                                                label="Others' video"
                                                value={receiveVideoQuality}
                                                onChange={(v) => onChangeReceiveVideoQuality?.(v as VideoQualityChoice)}
                                                options={RECEIVE_VIDEO_QUALITY_OPTIONS}
                                                isLight={isLight}
                                            />
                                            <div className={`mt-1.5 text-[10.5px] leading-4 ${subtleText}`}>The most you download per camera. Small tiles still use less.</div>
                                        </div>
                                    </div>
                                    <div className={`mt-3 rounded-xl px-3 py-2.5 ${isLight ? "bg-black/[0.03]" : "bg-white/[0.04]"}`}>
                                        <div className="text-[11px] font-semibold">Optimize performance</div>
                                        <ul className={`mt-1.5 list-disc space-y-1 pl-4 text-[10.5px] leading-4 ${subtleText}`}>
                                            {PERFORMANCE_TIPS.map((tip) => <li key={tip}>{tip}</li>)}
                                        </ul>
                                    </div>
                                </div>
                            </section>

                            <section id="shortcuts" className="scroll-mt-4">
                                <div className={`rounded-2xl p-3.5 ${sectionCls}`}>
                                    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                                        <div className="min-w-0">
                                            <div className="text-[12px] font-semibold">Voice control hotkey</div>
                                            <div className={`mt-0.5 text-[10.5px] leading-4 ${subtleText}`}>
                                                Focus the shortcut and press a new key combination.
                                            </div>
                                        </div>
                                        <button
                                            type="button"
                                            className={`h-9 min-w-[110px] shrink-0 rounded-xl px-3 text-[11px] font-semibold outline-none focus:ring-2 focus:ring-indigo-400 ${ghostBtn}`}
                                            title="Focus, then press a new hotkey"
                                            onKeyDown={(event) => {
                                                const physicalKey = /^Key[A-Z]$/.test(event.code)
                                                    ? event.code.slice(3)
                                                    : /^Digit[0-9]$/.test(event.code)
                                                        ? event.code.slice(5)
                                                        : "";
                                                const key = physicalKey || (event.key.length === 1 ? event.key.toUpperCase() : event.key);
                                                if (["Control", "Alt", "Shift", "Meta"].includes(key)) return;
                                                event.preventDefault();
                                                const next = [
                                                    event.ctrlKey ? "Ctrl" : "",
                                                    event.altKey ? "Alt" : "",
                                                    event.shiftKey ? "Shift" : "",
                                                    event.metaKey ? "Meta" : "",
                                                    key === " " ? "Space" : key,
                                                ].filter(Boolean).join("+");
                                                if (next) onChangeVoiceUiHotkey?.(next);
                                            }}
                                        >
                                            {voiceUiHotkey}
                                        </button>
                                    </div>
                                </div>
                            </section>

                            <section id="audio-devices" className="scroll-mt-4 space-y-3">
                                <div className={`rounded-2xl p-3.5 ${sectionCls}`}>
                                    <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                                        <div>
                                            <div className="text-[12px] font-semibold">Audio & devices</div>
                                            <div className={`mt-0.5 text-[10.5px] ${subtleText}`}>Choose inputs and outputs, then test only if something feels wrong.</div>
                                        </div>
                                        <div className="flex flex-wrap gap-1.5">
                                            <HelpButton compact isLight={isLight} onClick={() => setRecoveryGuideOpen("quick")}>Rescue</HelpButton>
                                            <HelpButton compact isLight={isLight} onClick={() => setRecoveryGuideOpen("camera")}>Camera</HelpButton>
                                            <HelpButton compact isLight={isLight} onClick={() => setRecoveryGuideOpen("microphone")}>Mic</HelpButton>
                                            <HelpButton compact isLight={isLight} onClick={() => setRecoveryGuideOpen("speakers")}>Sound</HelpButton>
                                        </div>
                                    </div>

                                    <div className="grid grid-cols-1 gap-2.5 md:grid-cols-3">
                                        <SelectField
                                            label="Microphone"
                                            value={selectedAudioInputId}
                                            onChange={(v) => { void onChangeAudioInput(v); }}
                                            options={audioInputOptions}
                                            isLight={isLight}
                                        />
                                        <SelectField
                                            label="Camera"
                                            value={selectedVideoInputId}
                                            onChange={(v) => { void onChangeVideoInput(v); }}
                                            options={videoInputOptions}
                                            isLight={isLight}
                                        />
                                        <SelectField
                                            label="Speakers"
                                            value={selectedAudioOutputId}
                                            onChange={onChangeAudioOutput}
                                            options={audioOutputOptions}
                                            isLight={isLight}
                                        />
                                    </div>

                                    {firefoxSafeUi ? (
                                        <div className={[
                                            "mt-3 rounded-xl border px-3 py-2 text-[10.5px] leading-4",
                                            isLight ? "border-amber-200 bg-amber-50 text-amber-800" : "border-amber-300/15 bg-amber-300/[0.06] text-amber-200/80",
                                        ].join(" ")}>
                                            Firefox: allow camera/mic from the browser lock icon, then choose the exact device.
                                        </div>
                                    ) : null}

                                    <div className="mt-3">
                                        <div className="mb-2 flex items-center justify-between">
                                            <div className="text-[11px] font-semibold">Microphone processing</div>
                                            <HelpButton compact isLight={isLight} onClick={() => setRecoveryGuideOpen("microphone")}>Guide</HelpButton>
                                        </div>
                                        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                                            <CompactToggleTile
                                                label="Echo cancellation"
                                                description="Reduce speaker echo."
                                                checked={echoCancellationEnabled}
                                                onChange={(v) => { void onChangeEchoCancellation(v); }}
                                                isLight={isLight}
                                            />
                                            <CompactToggleTile
                                                label="Noise suppression"
                                                description="Reduce keyboard and fan noise."
                                                checked={noiseSuppressionEnabled}
                                                onChange={(v) => { void onChangeNoiseSuppression(v); }}
                                                isLight={isLight}
                                            />
                                            <CompactToggleTile
                                                label="Auto gain control"
                                                description="Normalize mic loudness."
                                                checked={autoGainControlEnabled}
                                                onChange={(v) => { void onChangeAutoGainControl(v); }}
                                                isLight={isLight}
                                            />
                                        </div>
                                    </div>
                                </div>

                                <div className={`rounded-2xl ${sectionCls}`}>
                                    <button type="button" aria-expanded={soundTestOpen} aria-controls="room-settings-sound-test" onClick={() => setSoundTestOpen((value) => !value)} className="flex w-full items-center justify-between gap-3 rounded-2xl px-3.5 py-3 text-left">
                                        <div>
                                            <div className="text-[11.5px] font-semibold">Advanced sound test</div>
                                            <div className={`mt-0.5 text-[10px] ${subtleText}`}>Speaker test, microphone monitor and input meter.</div>
                                        </div>
                                        <span aria-hidden="true" className={`ms-prejoin-chevron text-[11px] ${subtleText}`} data-open={soundTestOpen}>⌄</span>
                                    </button>
                                    <PreJoinDisclosure open={soundTestOpen} id="room-settings-sound-test">
                                    <div className="px-3 pb-3">
                                        <SoundTestSection
                                            isLight={isLight}
                                            sectionCls={isLight ? "bg-black/[0.018] border border-black/[0.06]" : "bg-black/10 border border-white/[0.06]"}
                                            ghostBtn={ghostBtn}
                                            subtleText={subtleText}
                                            selectedAudioInputId={selectedAudioInputId}
                                            selectedAudioOutputId={selectedAudioOutputId}
                                            echoCancellationEnabled={echoCancellationEnabled}
                                            noiseSuppressionEnabled={noiseSuppressionEnabled}
                                            autoGainControlEnabled={autoGainControlEnabled}
                                        />
                                    </div>
                                    </PreJoinDisclosure>
                                </div>

                                <div className={`rounded-2xl p-3.5 ${sectionCls}`}>
                                    <div className="mb-2 text-[11.5px] font-semibold">Room sounds</div>
                                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                                        <CompactToggleTile
                                            label="Participant joined"
                                            description="Play a join notification."
                                            checked={joinSoundEnabled}
                                            onChange={onChangeJoinSoundEnabled}
                                            isLight={isLight}
                                        />
                                        <CompactToggleTile
                                            label="Participant left"
                                            description="Play a leave notification."
                                            checked={leaveSoundEnabled}
                                            onChange={onChangeLeaveSoundEnabled}
                                            isLight={isLight}
                                        />
                                        <CompactToggleTile
                                            label="Timeline sounds"
                                            description="Play stage transition sounds."
                                            checked={stageSoundsEnabled}
                                            onChange={onChangeStageSoundsEnabled}
                                            isLight={isLight}
                                        />
                                    </div>
                                    <div className="mt-3 grid grid-cols-1 gap-4 md:grid-cols-2">
                                        <SliderField
                                            label="Stage sounds volume"
                                            min={0}
                                            max={100}
                                            step={1}
                                            value={stageSoundsVolume}
                                            onChange={onChangeStageSoundsVolume}
                                            disabled={!stageSoundsEnabled}
                                            isLight={isLight}
                                            valueSuffix="%"
                                        />
                                        <div>
                                            <SliderField
                                                label="Default remote volume"
                                                min={25}
                                                max={300}
                                                step={5}
                                                value={defaultRemoteVolumePct}
                                                onChange={onDefaultRemoteVolumePctChange}
                                                isLight={isLight}
                                                valueSuffix="%"
                                            />
                                            <div className="mt-2 flex flex-wrap gap-1.5">
                                                {[100, 125, 150].map((value) => (
                                                    <button
                                                        key={value}
                                                        type="button"
                                                        onClick={() => onDefaultRemoteVolumePctChange(value)}
                                                        className={`h-7 rounded-lg px-2 text-[9.5px] font-semibold ${ghostBtn}`}
                                                    >
                                                        {value}%
                                                    </button>
                                                ))}
                                                <button
                                                    type="button"
                                                    onClick={onResetAllParticipantVolumes}
                                                    className={`h-7 rounded-lg px-2 text-[9.5px] font-semibold ${ghostBtn}`}
                                                >
                                                    Reset people
                                                </button>
                                            </div>
                                        </div>
                                    </div>
                                </div>
                            </section>

                            <section id="camera-effects" className="scroll-mt-4">
                                <div className={`rounded-2xl p-3.5 ${sectionCls}`}>
                                    <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                                        <div>
                                            <div className="text-[12px] font-semibold">Camera & effects</div>
                                            <div className={`mt-0.5 text-[10.5px] ${subtleText}`}>Framing, preview, correction and virtual background.</div>
                                        </div>
                                        <HelpButton compact isLight={isLight} onClick={() => setRecoveryGuideOpen("camera")}>Camera guide</HelpButton>
                                    </div>

                                    <div className="grid grid-cols-1 gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(280px,0.8fr)]">
                                        <div className="space-y-3">
                                            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                                                <div className={[
                                                    "rounded-xl border p-3",
                                                    isLight ? "bg-black/[0.025] border-black/[0.07]" : "bg-white/[0.035] border-white/[0.07]",
                                                ].join(" ")}>
                                                    <div className="mb-2 text-[11px] font-semibold">Camera framing</div>
                                                    <div className={`grid grid-cols-2 gap-1 rounded-lg p-1 ${isLight ? "bg-black/[0.045]" : "bg-white/[0.06]"}`}>
                                                        {([
                                                            ["full", "Full view"],
                                                            ["fill", "Fill tile"],
                                                        ] as const).map(([value, label]) => {
                                                            const active = cameraFramingMode === value;
                                                            return (
                                                                <button
                                                                    key={value}
                                                                    type="button"
                                                                    onClick={() => onChangeCameraFramingMode(value)}
                                                                    className={`h-8 rounded-md text-[10.5px] font-semibold transition-colors ${active ? activeBtn : ""}`}
                                                                >
                                                                    {label}
                                                                </button>
                                                            );
                                                        })}
                                                    </div>
                                                </div>
                                                <CompactToggleTile
                                                    label="Mirror camera"
                                                    description="Flip your camera horizontally."
                                                    checked={previewMirrored}
                                                    onChange={onTogglePreviewMirrored}
                                                    isLight={isLight}
                                                />
                                            </div>

                                            {!disableFxControls ? (
                                                <>
                                                    <div className={[
                                                        "rounded-xl border p-3",
                                                        isLight ? "bg-black/[0.025] border-black/[0.07]" : "bg-white/[0.035] border-white/[0.07]",
                                                    ].join(" ")}>
                                                        <div className="flex flex-wrap items-center justify-between gap-2">
                                                            <div className="text-[11px] font-semibold">Video effect</div>
                                                            <div className="flex flex-wrap gap-1.5">
                                                                {([
                                                                    ["off", "None"],
                                                                    ["blur", "Blur"],
                                                                    ["bg", "Background image"],
                                                                ] as const).map(([value, label]) => (
                                                                    <button
                                                                        key={value}
                                                                        type="button"
                                                                        onClick={() => void safeApplyMode(value, "mode-button")}
                                                                        disabled={effectiveFxApplying}
                                                                        className={`h-8 rounded-lg px-3 text-[10.5px] font-semibold ${mode === value ? activeBtn : ghostBtn}`}
                                                                    >
                                                                        {label}
                                                                    </button>
                                                                ))}
                                                            </div>
                                                        </div>
                                                        <div className={`mt-2 text-[10px] ${subtleText}`}>
                                                            {effectiveFxApplying ? "Applying effect…" : fxStatusText || "Ready"}
                                                        </div>
                                                        {fxError ? <div className="mt-2 text-[10.5px] text-red-500 break-words">{fxError}</div> : null}
                                                    </div>

                                                    <RoomSettingsDisclosure open={mode === "blur"}>
                                                        <div className={[
                                                            "rounded-xl border p-3",
                                                            isLight ? "bg-black/[0.025] border-black/[0.07]" : "bg-white/[0.035] border-white/[0.07]",
                                                        ].join(" ")}>
                                                            <SliderField
                                                                label="Blur strength"
                                                                min={4}
                                                                max={30}
                                                                step={2}
                                                                value={blurDraft}
                                                                onChange={scheduleBlurChange}
                                                                isLight={isLight}
                                                                valueSuffix="px"
                                                            />
                                                        </div>
                                                    </RoomSettingsDisclosure>

                                                    <div className={[
                                                        "rounded-xl border p-3",
                                                        isLight ? "bg-black/[0.025] border-black/[0.07]" : "bg-white/[0.035] border-white/[0.07]",
                                                    ].join(" ")}>
                                                        <CompactToggleTile
                                                            label="Enable color correction"
                                                            description="Publish brightness, contrast and saturation adjustments."
                                                            checked={colorCorrectionEnabled}
                                                            onChange={onToggleColorCorrection}
                                                            isLight={isLight}
                                                        />
                                                        <RoomSettingsDisclosure open={colorCorrectionEnabled}>
                                                            <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
                                                                <SliderField
                                                                    label="Brightness"
                                                                    min={50}
                                                                    max={150}
                                                                    value={brightness}
                                                                    onChange={onChangeBrightness}
                                                                    isLight={isLight}
                                                                />
                                                                <SliderField
                                                                    label="Contrast"
                                                                    min={50}
                                                                    max={150}
                                                                    value={contrast}
                                                                    onChange={onChangeContrast}
                                                                    isLight={isLight}
                                                                />
                                                                <SliderField
                                                                    label="Saturation"
                                                                    min={50}
                                                                    max={180}
                                                                    value={saturate}
                                                                    onChange={onChangeSaturate}
                                                                    isLight={isLight}
                                                                />
                                                            </div>
                                                        </RoomSettingsDisclosure>
                                                    </div>
                                                </>
                                            ) : null}
                                        </div>

                                        <div className="space-y-3">
                                            <div className={[
                                                "rounded-xl border p-3",
                                                isLight ? "bg-black/[0.025] border-black/[0.07]" : "bg-white/[0.035] border-white/[0.07]",
                                            ].join(" ")}>
                                                <button
                                                    type="button"
                                                    onClick={() => setPreviewOpen((value) => !value)}
                                                    aria-expanded={previewOpen}
                                                    aria-controls="room-settings-camera-preview"
                                                    className="flex w-full items-center justify-between gap-3 text-left"
                                                >
                                                    <div>
                                                        <div className="text-[11px] font-semibold">Camera preview</div>
                                                        <div className={`mt-0.5 text-[10px] ${subtleText}`}>Open only when you need to inspect effects.</div>
                                                    </div>
                                                    <span className={`text-[10.5px] font-semibold ${subtleText}`}>{previewOpen ? "Hide" : "Open preview"}</span>
                                                </button>
                                                <RoomSettingsDisclosure open={previewOpen} id="room-settings-camera-preview">
                                                    <div className="mt-3">
                                                        <VideoPreviewBox
                                                            track={previewOpen ? previewTrack : null}
                                                            filterCss={effectivePreviewFilterCss}
                                                            isLight={isLight}
                                                            label="Live preview"
                                                            mirrored={previewMirrored}
                                                            framingMode={cameraFramingMode}
                                                        />
                                                    </div>
                                                </RoomSettingsDisclosure>
                                            </div>

                                            <RoomSettingsDisclosure open={!disableFxControls && mode === "bg"}>
                                                <div className={[
                                                    "rounded-xl border p-3",
                                                    isLight ? "bg-black/[0.025] border-black/[0.07]" : "bg-white/[0.035] border-white/[0.07]",
                                                ].join(" ")}>
                                                    <div className="flex items-center justify-between gap-2">
                                                        <div>
                                                            <div className="text-[11px] font-semibold">Background image</div>
                                                            <div className={`mt-0.5 text-[10px] ${subtleText}`}>Upload your own or choose a preset.</div>
                                                        </div>
                                                        <div className="flex gap-1.5">
                                                            <label className={`ms-room-settings-upload flex h-8 cursor-pointer items-center rounded-lg px-2.5 text-[10px] font-semibold ${ghostBtn}`}>
                                                                Upload
                                                                <input
                                                                    type="file"
                                                                    accept="image/*"
                                                                    aria-label="Upload background image"
                                                                    onChange={(e) => {
                                                                        const file = e.target.files?.[0];
                                                                        if (!file) return;
                                                                        onUploadBg(file);
                                                                        e.currentTarget.value = "";
                                                                    }}
                                                                />
                                                            </label>
                                                            <button
                                                                type="button"
                                                                onClick={onResetBg}
                                                                disabled={!bgImageUrl || effectiveFxApplying}
                                                                className={`h-8 rounded-lg px-2.5 text-[10px] font-semibold ${ghostBtn}`}
                                                            >
                                                                Clear
                                                            </button>
                                                        </div>
                                                    </div>

                                                    {bgImageUrl ? (
                                                        <div className="mt-3 overflow-hidden rounded-xl border border-white/10">
                                                            <img src={bgImageUrl} alt="Selected background" className="aspect-video w-full object-cover" />
                                                        </div>
                                                    ) : null}

                                                    <div className="mt-3 grid grid-cols-2 gap-2">
                                                        {FX_BG_PRESETS.map((preset) => {
                                                            const selected = bgImageUrl === preset.url;
                                                            return (
                                                                <button
                                                                    key={preset.id}
                                                                    type="button"
                                                                    onClick={() => {
                                                                        onSetBgImageUrl(preset.url);
                                                                        void safeApplyMode("bg", "background-preset", preset.url);
                                                                    }}
                                                                    disabled={effectiveFxApplying}
                                                                    className={[
                                                                        "overflow-hidden rounded-xl border text-left",
                                                                        selected
                                                                            ? isLight ? "border-blue-500 ring-1 ring-blue-300" : "border-emerald-400 ring-1 ring-emerald-300/25"
                                                                            : isLight ? "border-[#D8D0D0]" : "border-[#3F3F46]",
                                                                    ].join(" ")}
                                                                >
                                                                    <img src={preset.url} alt={preset.label} className="aspect-[16/8] w-full object-cover" />
                                                                    <div className={`px-2 py-1.5 text-[9.5px] ${isLight ? "bg-white" : "bg-[#27272A]"}`}>{preset.label}</div>
                                                                </button>
                                                            );
                                                        })}
                                                    </div>
                                                    <div className={`mt-2 text-[9.5px] ${subtleText}`}>
                                                        {isCustomBackground ? "Custom uploaded background selected." : bgImageUrl ? "Preset background selected." : "No background selected."}
                                                    </div>
                                                </div>
                                            </RoomSettingsDisclosure>
                                        </div>
                                    </div>
                                </div>
                            </section>
                        </div>
                    </div>
                </div>
            </div>

            <RecoveryGuideModal
                guideKey={recoveryGuideOpen}
                onClose={() => setRecoveryGuideOpen(null)}
                isLight={isLight}
            />
        </div>
    );

}

export default RoomSettingsModalLiveKit;
