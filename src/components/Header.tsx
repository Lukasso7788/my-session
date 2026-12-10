import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useLocation } from "react-router-dom";
import { useCreateSessionModal } from "../context/CreateSessionModalContext";
import { useAuth } from "../context/AuthContext";
import {
    isPersonalPaywallForced,
    type EntitlementState,
} from "../lib/entitlements";
import { getPaywallDecision } from "../lib/paywall";
import PaywallModal from "./PaywallModal";
import FreeSessionsNotice from "./FreeSessionsNotice";
import { HEADER_NOTICE_SLOT_ID } from "../lib/headerNoticeSlot";
import HeaderPlanBadge from "./HeaderPlanBadge";
import { useAccountEntitlement } from "../hooks/useAccountEntitlement";
import { getFreeSessionUsage } from "../lib/freeSessionNotice";
import { PAYWALL_ENABLED } from "../lib/flags";
import { getMembershipBadge, isComplimentaryPro } from "../lib/membershipPresentation";
import { defaultAvatarUrl } from "../lib/defaultAvatar";
import { supabase } from "../lib/supabase";

import { ANDROID_APP_PAGE_PATH, APP_DOWNLOAD_PAGE_PATH } from "../lib/appDownloads";

const BRAND_BLACK = "#2F2F2F";

function WindowsAppIcon({ className = "h-5 w-5" }: { className?: string }) {
    return (
        <svg className={className} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
            <path d="M2 4.4 10.8 3v8.2H2V4.4Zm10.2-1.6L22 1.3v9.9h-9.8V2.8ZM2 12.6h8.8v8.2L2 19.4v-6.8Zm10.2 0H22v9.9L12.2 21v-8.4Z" />
        </svg>
    );
}

function AppDownloadOptions({ onSelect }: { onSelect?: () => void }) {
    return (
        <div className="px-4 py-3 border-t border-b border-borderGray">
            <p className="mb-2 text-xs font-medium text-gray-500">Get the app</p>
            <div className="grid grid-cols-2 gap-2">
                <Link
                    to={APP_DOWNLOAD_PAGE_PATH}
                    onClick={onSelect}
                    aria-label="View MySession app downloads"
                    title="View app downloads"
                    className="flex min-h-12 flex-col items-center justify-center gap-1 rounded-lg border border-gray-200 py-2 text-xs font-medium text-brandBlack transition hover:border-green-500 hover:bg-green-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-green-600"
                >
                    <WindowsAppIcon />
                    <span>Windows</span>
                </Link>
                <Link
                    to={ANDROID_APP_PAGE_PATH}
                    onClick={onSelect}
                    aria-label="View Android app download"
                    title="Download MySession for Android"
                    className="flex min-h-12 flex-col items-center justify-center gap-1 rounded-lg border border-gray-200 bg-white py-2 text-xs font-medium text-brandBlack hover:bg-gray-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-green-600"
                >
                    <img src="/icons/android-app.svg" alt="" className="h-5 w-5" />
                    <span>Android</span>
                </Link>
            </div>
        </div>
    );
}

const tabs = [
    {
        id: "group",
        label: "Schedule",
        iconActive: "/icons/group-active-black.svg",
        iconInactive: "/icons/group-inactive.svg",
    },
    {
        id: "infinite",
        label: "24/7 sessions",
        iconActive: "/icons/infinite-active-black.svg",
        iconInactive: "/icons/infinite-inactive.svg",
    },
    {
        id: "one-on-one",
        label: "1-on-1",
        iconActive: "/icons/one-on-one-inactive.svg",
        iconInactive: "/icons/one-on-one-inactive.svg",
    },
] as const;

type SessionTabId = (typeof tabs)[number]["id"];

function getPlanPopoverTitle(state: EntitlementState | null): string {
    if (!state?.isLoggedIn) return "";
    if (state.isUnlimited && state.entitlement?.plan === "founding_free") return "Founding Member Pro";
    return state.isUnlimited ? "Pro plan" : "Free plan";
}

function getPlanPopoverText(state: EntitlementState | null): string {
    if (!state?.isLoggedIn) return "";

    const plan = String(state?.entitlement?.plan || "free").toLowerCase();
    const status = String(state?.entitlement?.status || "active").toLowerCase();

    if (state.isUnlimited && isComplimentaryPro(state.entitlement)) {
        return "Your complimentary Pro access is active. No recurring payments or automatic renewal.";
    }

    if (state.isUnlimited && (plan === "pro_monthly" || plan === "pro_yearly")) {
        return "Manage your plan, billing and cancellation in account settings.";
    }

    if (state.isUnlimited && plan === "founding_free") {
        return "Free permanent Pro access as a founding member. No subscription or renewal payments.";
    }

    if (state.isUnlimited && plan === "lifetime") {
        return "Your purchased Lifetime Pro access is active. No renewal payments.";
    }

    const usage = getFreeSessionUsage({ ...state, enabled: PAYWALL_ENABLED });
    if (usage) return `${usage.title}. ${Math.min(usage.used, usage.limit)} of ${usage.limit} free sessions used.`;
    if (state.lifetimeSessionsCount === null) return "Your session usage is temporarily unavailable.";
    return `${state.lifetimeSessionsCount} sessions attended. Your plan is Free${status === "trialing" ? " (trial)" : ""}.`;
}

export default function Header() {
    const navigate = useNavigate();
    const location = useLocation();
    const isUnifiedSessions = location.pathname === "/sessions";
    const sessionTabs = tabs;
    const modal = useCreateSessionModal();
    const { user, profile, loading, signOut } = useAuth();

    const [showUserMenu, setShowUserMenu] = useState(false);
    const [adminWork, setAdminWork] = useState<{ userId: string; reports: number; applications: number } | null>(null);
    const counts = adminWork?.userId === user?.id ? adminWork : null;
    const adminTotal = counts ? counts.reports + counts.applications : 0;
    useEffect(() => {
        const userId = user?.id;
        if (!userId) return;
        let stopped = false;
        let timer: number | undefined;
        const refresh = async () => {
            window.clearTimeout(timer);
            const { data, error } = await supabase.rpc("admin_work_counts");
            if (stopped) return;
            if (!error) setAdminWork(data ? { userId, reports: data.reports, applications: data.applications } : null);
            if (data || error) timer = window.setTimeout(refresh, 30_000);
        };
        void refresh();
        window.addEventListener("mysession:admin-work-changed", refresh);
        return () => {
            stopped = true;
            window.clearTimeout(timer);
            window.removeEventListener("mysession:admin-work-changed", refresh);
        };
    }, [user?.id, location.pathname]);
    const [showDesktopNotice, setShowDesktopNotice] = useState(() => {
        try {
            return window.sessionStorage.getItem("mysession-desktop-notice-dismissed") !== "1";
        } catch {
            return true;
        }
    });
    const [mobileMenu, setMobileMenu] = useState(false);
    const [hoverCreate, setHoverCreate] = useState(false);

    const [sessionsOpen, setSessionsOpen] = useState(false);
    const [hoveredSessionTab, setHoveredSessionTab] = useState<SessionTabId | null>(null);
    const dropdownRef = useRef<HTMLDivElement | null>(null);

    const { state: entitlementState } = useAccountEntitlement(user?.id, location.pathname);
    const [planBadgeOpen, setPlanBadgeOpen] = useState(false);
    const planBadgeWrapRef = useRef<HTMLDivElement | null>(null);
    const planBadgeCloseTimeoutRef = useRef<number | null>(null);

    const [paywallOpen, setPaywallOpen] = useState(false);

    const avatarSrc =
        profile?.avatar_url ||
        defaultAvatarUrl(profile?.full_name);

    const activeSessionsTab: SessionTabId = useMemo(() => {
        if (isUnifiedSessions && new URLSearchParams(location.search).get("tab") !== "one-on-one") return location.hash === "#infinite-rooms" || (!location.hash && new URLSearchParams(location.search).get("tab") === "infinite") ? "infinite" : "group";
        if (location.pathname === "/one-on-one") return "one-on-one";

        const params = new URLSearchParams(location.search);
        const tab = (params.get("tab") || (location.pathname === "/sessions" ? "infinite" : "group")).toLowerCase();

        if (tab === "infinite" || tab === "one-on-one" || tab === "group") return tab as SessionTabId;
        return "group";
    }, [isUnifiedSessions, location.hash, location.pathname, location.search]);

    const planBadgeLabel = getMembershipBadge({
        isLoggedIn: Boolean(entitlementState?.isLoggedIn),
        isUnlimited: Boolean(entitlementState?.isUnlimited),
        plan: entitlementState?.entitlement?.plan,
    });
    const planPopoverTitle = useMemo(() => getPlanPopoverTitle(entitlementState), [entitlementState]);
    const planPopoverText = useMemo(() => getPlanPopoverText(entitlementState), [entitlementState]);

    const paywallDecision = useMemo(() => {
        if (!entitlementState) return null;

        return getPaywallDecision({
            entitlement: entitlementState.entitlement,
            usage: entitlementState.usage,
            lifetimeSessionsCount: entitlementState.lifetimeSessionsCount,
            hostingAccess: entitlementState.hostingAccess,
        });
    }, [entitlementState]);

    const paywallBlocked = isPersonalPaywallForced(entitlementState)
        ? true
        : !!paywallDecision?.blocked;

    useEffect(() => {
        console.log("[PAYWALL Header]", {
            entitlementState,
            paywallDecision,
        });
    }, [entitlementState, paywallDecision]);

    useEffect(() => {
        function onDocClick(e: MouseEvent) {
            if (!dropdownRef.current) return;
            if (!dropdownRef.current.contains(e.target as Node)) setSessionsOpen(false);
        }

        function onEsc(e: KeyboardEvent) {
            if (e.key === "Escape") {
                setSessionsOpen(false);
                setPlanBadgeOpen(false);
                setPaywallOpen(false);
            }
        }

        document.addEventListener("mousedown", onDocClick);
        document.addEventListener("keydown", onEsc);

        return () => {
            document.removeEventListener("mousedown", onDocClick);
            document.removeEventListener("keydown", onEsc);
        };
    }, []);

    useEffect(() => {
        function onDocClick(e: MouseEvent) {
            if (!planBadgeWrapRef.current) return;
            if (!planBadgeWrapRef.current.contains(e.target as Node)) {
                setPlanBadgeOpen(false);
            }
        }

        document.addEventListener("mousedown", onDocClick);
        return () => {
            document.removeEventListener("mousedown", onDocClick);
        };
    }, []);

    useEffect(() => {
        setMobileMenu(false);
        setSessionsOpen(false);
        setShowUserMenu(false);
        setPlanBadgeOpen(false);
        setPaywallOpen(false);
    }, [location.pathname, location.search]);

    useEffect(() => {
        if (!mobileMenu) return;
        const prev = document.body.style.overflow;
        document.body.style.overflow = "hidden";
        return () => {
            document.body.style.overflow = prev;
        };
    }, [mobileMenu]);

    useEffect(() => {
        return () => {
            if (planBadgeCloseTimeoutRef.current != null) {
                window.clearTimeout(planBadgeCloseTimeoutRef.current);
            }
        };
    }, []);

    const goToSessions = (tabId: SessionTabId) => {
        if (tabId !== "one-on-one") {
            navigate(`/sessions#${tabId === "infinite" ? "infinite-rooms" : "schedule"}`);
        } else {
            navigate(`/sessions?tab=${tabId}`);
        }
        setSessionsOpen(false);
        setMobileMenu(false);
    };

    const handlePlanBadgeClick = () => {
        if (!planBadgeLabel) return;

        if (planBadgeLabel === "Free") {
            navigate("/pricing");
            return;
        }

        setPlanBadgeOpen((v) => !v);
    };

    const openPlanPopover = () => {
        if (planBadgeCloseTimeoutRef.current != null) {
            window.clearTimeout(planBadgeCloseTimeoutRef.current);
            planBadgeCloseTimeoutRef.current = null;
        }
        setPlanBadgeOpen(true);
    };

    const closePlanPopoverWithDelay = () => {
        if (planBadgeCloseTimeoutRef.current != null) {
            window.clearTimeout(planBadgeCloseTimeoutRef.current);
        }

        planBadgeCloseTimeoutRef.current = window.setTimeout(() => {
            setPlanBadgeOpen(false);
            planBadgeCloseTimeoutRef.current = null;
        }, 140);
    };

    const handleCreateSessionClick = () => {
        if (paywallBlocked) {
            setPaywallOpen(true);
            return;
        }

        modal.open();
    };

    return (
        <>
            <header className="border-b border-borderGray bg-white sticky top-0 z-30">
                <div className="w-full px-5 md:px-8 py-5 flex items-center justify-between gap-3 lg:gap-6">
                    <nav className="hidden lg:flex items-center gap-6 flex-1 text-sm text-[#2E2E2E]">
                        <div className="relative" ref={dropdownRef}>
                            <button
                                onClick={() => setSessionsOpen((v) => !v)}
                                onMouseEnter={() => setSessionsOpen(true)}
                                className="hover:text-[#2F2F2F] inline-flex items-center gap-1.5"
                            >
                                Sessions
                                <span
                                    className={["transition-transform", sessionsOpen ? "rotate-180" : "rotate-0"].join(" ")}
                                    aria-hidden
                                >
                                    <img src="/icons/arrow.svg" className="w-3 h-3" alt="" />
                                </span>
                            </button>

                            {sessionsOpen && (
                                <div
                                    className="absolute left-0 top-9 w-[240px] bg-white rounded-2xl shadow-lg border border-borderGray z-40 p-2"
                                    onMouseLeave={() => {
                                        setHoveredSessionTab(null);
                                        setSessionsOpen(false);
                                    }}
                                >
                                    {sessionTabs.map((t) => {
                                        const isHover = hoveredSessionTab === t.id;
                                        const isActive = activeSessionsTab === t.id;
                                        const showActiveIcon = isHover || isActive;

                                        return (
                                            <button
                                                key={t.id}
                                                onClick={() => goToSessions(t.id)}
                                                onMouseEnter={() => setHoveredSessionTab(t.id)}
                                                onMouseLeave={() => setHoveredSessionTab(null)}
                                                className={[
                                                    "w-full flex items-center gap-3 px-3 py-2 rounded-xl text-left transition-colors",
                                                    isHover ? "bg-black/5" : "bg-transparent",
                                                ].join(" ")}
                                            >
                                                <img src={showActiveIcon ? t.iconActive : t.iconInactive} className="w-5 h-5" alt="" />
                                                <span
                                                    className={[
                                                        "text-sm",
                                                        isHover || isActive ? `text-[${BRAND_BLACK}]` : "text-[#2E2E2E]",
                                                    ].join(" ")}
                                                    style={isHover || isActive ? { color: BRAND_BLACK } : undefined}
                                                >
                                                    {t.label}
                                                </span>
                                            </button>
                                        );
                                    })}
                                </div>
                            )}
                        </div>

                        <button onClick={() => navigate("/pricing")} className="hover:text-[#2F2F2F]">
                            Pricing
                        </button>

                        <button onClick={() => navigate("/tasks")} className="hover:text-[#2F2F2F]">
                            Tasks
                        </button>

                        {/* Hosts and Leaderboard are for signed-in members. Until the right
                            side has room (Create a session and the avatar) they stay here. */}
                        {user ? (
                            <>
                                <button onClick={() => navigate("/hosts")} className="hover:text-[#2F2F2F] 2xl:hidden">
                                    Hosts
                                </button>

                                <button onClick={() => navigate("/leaderboard")} className="hover:text-[#2F2F2F] 2xl:hidden">
                                    Leaderboard
                                </button>
                            </>
                        ) : null}
                    </nav>

                    <div className="flex-1 flex justify-start lg:flex-none lg:justify-center">
                        <div className="relative inline-flex items-center justify-center" ref={planBadgeWrapRef}>
                            <button
                                onClick={() => navigate("/")}
                                className="text-[28px] md:text-4xl font-extrabold text-brandBlack hover:opacity-80 transition"
                            >
                                MySession
                            </button>

                            {planBadgeLabel ? (
                                <HeaderPlanBadge
                                    label={planBadgeLabel}
                                    open={planBadgeOpen}
                                    title={planPopoverTitle}
                                    description={planPopoverText}
                                    onBadgeClick={handlePlanBadgeClick}
                                    onOpen={openPlanPopover}
                                    onClose={closePlanPopoverWithDelay}
                                    onActionClick={() => {
                                        setPlanBadgeOpen(false);
                                        navigate(planBadgeLabel === "Free" ? "/pricing" : "/settings#subscription");
                                    }}
                                />
                            ) : null}
                        </div>
                    </div>

                    <div className="flex items-center justify-end gap-3 flex-1">
                        <div className={`mr-1 hidden items-center gap-1 ${user ? "2xl:flex" : ""}`}>
                            {user && ([
                                ["/hosts", "Hosts"],
                                ["/leaderboard", "Leaderboard"],
                            ] as const).map(([path, label]) => {
                                const active = location.pathname === path;
                                return (
                                    <button
                                        key={path}
                                        onClick={() => navigate(path)}
                                        aria-current={active ? "page" : undefined}
                                        className={`h-10 px-3 text-sm transition-colors ${active ? "text-[#2F2F2F]" : "text-[#2E2E2E] hover:text-[#2F2F2F]"}`}
                                    >
                                        {label}
                                    </button>
                                );
                            })}
                        </div>

                        {loading ? null : (
                            <>
                                {!user && (
                                    <>
                                        <button
                                            onClick={() => navigate("/login")}
                                            className="hidden sm:inline-flex px-4 py-2 rounded-full border border-gray-300 text-sm hover:bg-slate-50"
                                        >
                                            Log in
                                        </button>

                                        <button
                                            onClick={() => navigate("/register")}
                                            className="hidden sm:inline-flex px-4 py-2 rounded-full bg-brandBlack text-white text-sm hover:opacity-90"
                                        >
                                            Sign up
                                        </button>
                                    </>
                                )}

                                {user && (
                                    <>
                                        <button
                                            onClick={handleCreateSessionClick}
                                            onMouseEnter={() => setHoverCreate(true)}
                                            onMouseLeave={() => setHoverCreate(false)}
                                            className={`
                        hidden md:inline-flex items-center gap-2 px-6 py-3 rounded-full
                        border text-base font-medium transition-colors duration-200
                        border-[#2F2F2F]
                        ${hoverCreate ? "bg-[#2F2F2F] text-white" : "hover:bg-slate-50"}
                      `}
                                        >
                                            <img
                                                src={hoverCreate ? "/icons/create-session-white.svg" : "/icons/create-session.svg"}
                                                className="w-5 h-5"
                                                alt=""
                                            />
                                            <span>Create session</span>
                                        </button>

                                        <button onClick={() => setShowUserMenu((v) => !v)} className="relative hidden sm:flex items-center" aria-label={adminTotal ? `Account menu, ${adminTotal} pending admin items` : "Account menu"} aria-expanded={showUserMenu}>
                                            <img
                                                src={avatarSrc}
                                                className="w-[42px] h-[42px] md:w-[50px] md:h-[50px] rounded-full border border-borderGray object-cover"
                                                alt=""
                                            />
                                            {adminTotal > 0 && <span aria-hidden="true" className="absolute -bottom-1 -right-1 grid h-5 min-w-5 place-items-center rounded-full bg-red-600 px-1 text-[10px] font-bold leading-none text-white ring-2 ring-white">{adminTotal > 99 ? "99+" : adminTotal}</span>}
                                        </button>

                                        {showUserMenu && (
                                            <div className="hidden sm:block absolute right-0 top-14 w-52 bg-white rounded-xl shadow-lg border border-borderGray z-40 overflow-hidden">
                                                {counts && <Link to="/admin" onClick={() => setShowUserMenu(false)} className="block border-b border-borderGray px-4 py-2 text-sm hover:bg-slate-50">
                                                    <span className="block font-semibold">Admin inbox</span>
                                                    <span className="text-xs text-[#606060]">Reports {counts.reports} · Hosting {counts.applications}</span>
                                                </Link>}
                                                <button
                                                    onClick={() => {
                                                        navigate("/profile");
                                                        setShowUserMenu(false);
                                                    }}
                                                    className="w-full text-left px-4 py-2 text-sm font-light hover:bg-slate-50"
                                                >
                                                    Profile
                                                </button>

                                                <button
                                                    onClick={() => {
                                                        navigate("/settings");
                                                        setShowUserMenu(false);
                                                    }}
                                                    className="w-full text-left px-4 py-2 text-sm font-light hover:bg-slate-50"
                                                >
                                                    Settings
                                                </button>

                                                <AppDownloadOptions onSelect={() => setShowUserMenu(false)} />

                                                <button
                                                    onClick={() => {
                                                        navigate("/focus-shield");
                                                        setShowUserMenu(false);
                                                    }}
                                                    className="flex w-full items-center gap-2 px-4 py-2 text-left text-sm font-light hover:bg-slate-50"
                                                >
                                                    <img src="/icons/focusshield-logo.png" className="h-4 w-4" alt="" />
                                                    <span>AI Focus Shield</span>
                                                </button>

                                                <button
                                                    onClick={async () => {
                                                        await signOut();
                                                        navigate("/login");
                                                        setShowUserMenu(false);
                                                    }}
                                                    className="w-full text-left px-4 py-2 text-sm font-light text-red-600 hover:bg-red-50"
                                                >
                                                    Log out
                                                </button>
                                            </div>
                                        )}
                                    </>
                                )}

                                <button onClick={() => setMobileMenu(true)} className="relative lg:hidden flex items-center p-2">
                                    {adminTotal > 0 && <span className="absolute bottom-0 right-0 rounded-full bg-red-600 px-1 text-[10px] font-bold text-white">{adminTotal > 99 ? "99+" : adminTotal}</span>}
                                    <img src="/icons/burger-menu.svg" className="w-7 h-7" alt="Menu" />
                                </button>
                            </>
                        )}
                    </div>
                </div>

                {mobileMenu && (
                    <div className="fixed inset-0 z-50 bg-white w-screen h-[100dvh] overflow-x-hidden overflow-y-auto animate-fadeIn">
                        <div className="w-full min-w-0">
                            <div className="flex justify-between items-center px-5 py-4 border-b border-borderGray">
                                <span className="text-xl font-bold">Menu</span>
                                <button onClick={() => setMobileMenu(false)} className="p-2">
                                    <img src="/icons/close.svg" className="w-6 h-6" alt="Close" />
                                </button>
                            </div>

                            <div className="flex flex-col gap-6 p-6 text-lg text-brandBlack w-full min-w-0">
                                <div className="flex flex-col gap-3 w-full min-w-0">
                                    <button
                                        onClick={() => {
                                            navigate("/sessions");
                                            setMobileMenu(false);
                                        }}
                                        className="text-left"
                                    >
                                        Sessions
                                    </button>

                                    <div className="pl-2 flex flex-col gap-2 w-full min-w-0">
                                        {sessionTabs.map((t) => (
                                            <button
                                                key={t.id}
                                                onClick={() => goToSessions(t.id)}
                                                className={[
                                                    "flex items-center gap-3 px-3 py-2 rounded-xl border border-borderGray hover:bg-black/5 text-left w-full",
                                                    activeSessionsTab === t.id ? "bg-black/5" : "",
                                                ].join(" ")}
                                            >
                                                <img
                                                    src={activeSessionsTab === t.id ? t.iconActive : t.iconInactive}
                                                    className="w-5 h-5 shrink-0"
                                                    alt=""
                                                />
                                                <span className="text-base break-words">{t.label}</span>
                                            </button>
                                        ))}
                                    </div>
                                </div>

                                <button
                                    onClick={() => {
                                        navigate("/pricing");
                                        setMobileMenu(false);
                                    }}
                                    className="text-left"
                                >
                                    Pricing
                                </button>

                                <button
                                    onClick={() => {
                                        navigate("/tasks");
                                        setMobileMenu(false);
                                    }}
                                    className="text-left"
                                >
                                    Tasks
                                </button>

                                {user ? (
                                    <>
                                        <button
                                            onClick={() => {
                                                navigate("/hosts");
                                                setMobileMenu(false);
                                            }}
                                            className="text-left"
                                        >
                                            Hosts
                                        </button>

                                        <button
                                            onClick={() => {
                                                navigate("/leaderboard");
                                                setMobileMenu(false);
                                            }}
                                            className="text-left"
                                        >
                                            Leaderboard
                                        </button>
                                    </>
                                ) : null}

                                <button
                                    onClick={() => {
                                        navigate("/focus-shield");
                                        setMobileMenu(false);
                                    }}
                                    className="inline-flex items-center gap-3 text-left"
                                >
                                    <img src="/icons/focusshield-logo.png" className="h-5 w-5" alt="" />
                                    <span>AI Focus Shield</span>
                                </button>

                                {user && (
                                    <>
                                        <button
                                            onClick={() => {
                                                handleCreateSessionClick();
                                                setMobileMenu(false);
                                            }}
                                            className="inline-flex items-center gap-2 px-5 py-3 rounded-full border border-brandBlack text-base hover:bg-slate-100 w-full justify-center"
                                        >
                                            <img src="/icons/create-session.svg" className="w-5 h-5" alt="" />
                                            Create session
                                        </button>

                                        <button
                                            onClick={() => {
                                                navigate("/profile");
                                                setMobileMenu(false);
                                            }}
                                            className="text-left"
                                        >
                                            Profile
                                        </button>

                                        <button
                                            onClick={() => {
                                                navigate("/settings");
                                                setMobileMenu(false);
                                            }}
                                            className="text-left"
                                        >
                                            Settings
                                        </button>

                                        <AppDownloadOptions onSelect={() => setMobileMenu(false)} />

                                        <button
                                            onClick={async () => {
                                                await signOut();
                                                navigate("/login");
                                                setMobileMenu(false);
                                            }}
                                            className="text-red-600 text-left"
                                        >
                                            Log out
                                        </button>
                                    </>
                                )}

                                {!user && (
                                    <>
                                        <button
                                            onClick={() => {
                                                navigate("/login");
                                                setMobileMenu(false);
                                            }}
                                            className="px-4 py-3 rounded-full border border-gray-300 w-full"
                                        >
                                            Log in
                                        </button>

                                        <button
                                            onClick={() => {
                                                navigate("/register");
                                                setMobileMenu(false);
                                            }}
                                            className="px-4 py-3 rounded-full bg-brandBlack text-white w-full"
                                        >
                                            Sign up
                                        </button>
                                    </>
                                )}
                            </div>
                        </div>
                    </div>
                )}

                {showDesktopNotice && location.pathname !== APP_DOWNLOAD_PAGE_PATH && (
                    <div className="flex min-h-10 items-center justify-center gap-2 border-t border-green-100 bg-[#f0f9f1] px-4 py-2 text-center text-xs text-[#24532c] sm:text-sm" role="region" aria-label="MySession desktop app">
                        <WindowsAppIcon className="h-4 w-4 shrink-0" />
                        <span>MySession for Windows is available.</span>
                        <Link to={APP_DOWNLOAD_PAGE_PATH} className="shrink-0 font-semibold underline underline-offset-2 hover:text-green-800">Download app</Link>
                        <button
                            type="button"
                            aria-label="Dismiss desktop app announcement"
                            className="ml-1 rounded p-1 hover:bg-green-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-green-600"
                            onClick={() => {
                                setShowDesktopNotice(false);
                                try {
                                    window.sessionStorage.setItem("mysession-desktop-notice-dismissed", "1");
                                } catch {
                                    // The banner can still be dismissed when storage is unavailable.
                                }
                            }}
                        >
                            <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                                <path d="M5 5 19 19M19 5 5 19" />
                            </svg>
                        </button>
                    </div>
                )}
                {location.pathname === "/sessions" ? (
                    // Inside the sticky header so it stays attached while scrolling. Edge to
                    // edge; -mb-px lays its red bottom line over the header's own border.
                    <FreeSessionsNotice state={entitlementState} className="relative -mb-px border-t border-t-borderGray" />
                ) : null}
                {/* Pages pin their notice line here (SessionsNoticeBar). */}
                <div id={HEADER_NOTICE_SLOT_ID} />
            </header>

            <PaywallModal
                open={paywallOpen}
                onClose={() => setPaywallOpen(false)}
                title="Upgrade to create sessions"
                description="Your free access has ended. Subscribe or apply to host."
            />
        </>
    );
}
