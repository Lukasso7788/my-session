import {
    createContext,
    useContext,
    useState,
    useRef,
    useEffect,
    useCallback,
    ReactNode,
} from "react";
import type { User, Session } from "@supabase/supabase-js";
import { supabase } from "../lib/supabase";
import { withTimeout } from "../lib/promiseTimeout";
import { claimSignupTrial } from "../lib/signupTrial";
import { invalidateEntitlementStateCache } from "../lib/entitlements";
import { AUTH_PROFILE_READY_EVENT } from "../lib/authProfileEvents";

type Profile = {
    id: string;
    full_name: string | null;
    avatar_url: string | null;
    timezone: string | null;
};

type AuthContextValue = {
    user: User | null;
    session: Session | null;
    profile: Profile | null;
    loading: boolean;
    reloadProfile: () => Promise<void>;
    adoptSession: (session: Session) => void;
    signOut: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

async function captureProfileCountry(session: Session) {
    if (typeof window === "undefined" || !session?.user?.id || !session.access_token) return;

    const storageKey = `mysession_country_captured:${session.user.id}`;

    try {
        if (window.sessionStorage.getItem(storageKey) === "1") return;

        const response = await fetch("/api/livekit/admin", {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${session.access_token}`,
            },
            body: JSON.stringify({ action: "capture_profile_country" }),
        });

        if (response.ok) {
            window.sessionStorage.setItem(storageKey, "1");
        }
    } catch (error) {
        console.warn("[Auth] Country capture warning:", error);
    }
}

function profileFromAuthMetadata(user: User): Profile {
    const metadata = user.user_metadata || {};
    const fullName = String(
        metadata.full_name || metadata.name || user.email || "User"
    ).trim();
    const avatarUrl = String(
        metadata.avatar_url || metadata.picture || ""
    ).trim();

    return {
        timezone: String(metadata.timezone || metadata.time_zone || metadata.timeZone || metadata.tz || "").trim() || null,
        id: user.id,
        full_name: fullName || "User",
        avatar_url: avatarUrl || null,
    };
}

export function AuthProvider({ children }: { children: ReactNode }) {
    const authEventGenerationRef = useRef(0);
    const [user, setUser] = useState<User | null>(null);
    const [session, setSession] = useState<Session | null>(null);
    const [profile, setProfile] = useState<Profile | null>(null);
    const [loading, setLoading] = useState(true);
    const currentUserRef = useRef<User | null>(null);
    const [trialNotice, setTrialNotice] = useState("");
    const accountId = user?.id;
    const receipt = user?.user_metadata?.signup_trial_receipt;

    useEffect(() => {
        setTrialNotice("");
        if (!accountId) return;
        let cancelled = false;
        let timer: number;
        async function activate(attempt = 0) {
            try {
                const result = await claimSignupTrial(receipt);
                if (cancelled || !accountId) return;
                if (result === "granted" || result === "already_claimed") {
                    invalidateEntitlementStateCache(accountId);
                    window.dispatchEvent(new Event("trial-access-changed"));
                    if (result === "granted") setTrialNotice("Your free MySession Pro trial is active. See Settings for the end date.");
                } else if (result === "protected") {
                    setTrialNotice("Your current plan already has access or is managed separately. See Settings for details.");
                } else if (result === "ineligible") {
                    setTrialNotice("This invitation is for new accounts with an active link. Check Settings for your access.");
                }
            } catch {
                if (cancelled) return;
                if (attempt < 2) timer = window.setTimeout(() => void activate(attempt + 1), 2500 * (attempt + 1));
                else setTrialNotice("Couldn’t confirm your Pro trial. Reload the page to retry.");
            }
        }
        void activate();
        return () => { cancelled = true; window.clearTimeout(timer); };
    }, [accountId, receipt]);

    // Загружает профиль
    const loadProfile = useCallback(async (u: User | null) => {
        if (!u) {
            setProfile(null);
            return;
        }

        // Discord/Google already return a name and avatar in auth metadata.
        // Render those immediately while the durable profiles row catches up.
        const optimisticProfile = profileFromAuthMetadata(u);
        currentUserRef.current = u;
        setProfile((current) =>
            current?.id === u.id && current.avatar_url
                ? current
                : optimisticProfile
        );

        try {
            const { data, error } = await supabase
                .from("profiles")
                .select("id, full_name, avatar_url, timezone")
                .eq("id", u.id)
                .single();

            if (error) {
                console.warn("[Auth] Profile fetch warning:", error.message);
                return;
            }

            if (currentUserRef.current?.id === u.id) {
                setProfile(data as Profile);
            }
        } catch (err) {
            console.error("[Auth] loadProfile exception:", err);
        }
    }, []);

    const reloadProfile = useCallback(async () => {
        if (!user) return;
        await loadProfile(user);
    }, [user, loadProfile]);

    const adoptSession = useCallback((nextSession: Session) => {
        const nextUser = nextSession?.user ?? null;
        if (!nextUser?.id) return;

        authEventGenerationRef.current += 1;
        setSession(nextSession);
        setUser(nextUser);
        currentUserRef.current = nextUser;
        setLoading(false);
        void loadProfile(nextUser);
        void captureProfileCountry(nextSession);
    }, [loadProfile]);

    // 🌟 ВОССТАНОВЛЕНИЕ СЕССИИ + LISTENER
    useEffect(() => {
        let active = true;
        let signOutTimer: number | null = null;
        const isAuthCallback =
            typeof window !== "undefined" &&
            window.location.pathname.replace(/\/$/, "") === "/auth/callback";

        const restoreSession = async () => {
            const restoreGeneration = authEventGenerationRef.current;

            try {
                const {
                    data: { session },
                } = await withTimeout(
                    supabase.auth.getSession(),
                    10_000,
                    "Timed out while restoring the auth session."
                );

                // onAuthStateChange may deliver a fresh SIGNED_IN session while
                // this slower restore is still pending. Never let the stale
                // restore overwrite that newer auth state with null.
                if (
                    !active ||
                    authEventGenerationRef.current !== restoreGeneration
                ) {
                    return;
                }

                if (session) {
                    adoptSession(session);
                } else {
                    setSession(null);
                    setUser(null);
                    currentUserRef.current = null;
                }
            } catch (error) {
                console.warn("[Auth] Session restore warning:", error);
            } finally {
                if (active) setLoading(false);
            }
        };

        // AuthCallback owns the OAuth code/session exchange. Starting another
        // getSession here can contend for Supabase's browser auth lock.
        if (!isAuthCallback) void restoreSession();

        // Auth listener
        const {
            data: { subscription },
        } = supabase.auth.onAuthStateChange(
            (event, currentSession) => {
                if (!active) return;

                // Supabase can emit a late INITIAL_SESSION with `null` while an
                // OAuth/PKCE SIGNED_IN event has already restored the user on a
                // slower browser. Treating every null payload as a logout made
                // the avatar flash briefly and then returned the header to the
                // signed-out state. Only an explicit SIGNED_OUT event is allowed
                // to clear an already authenticated client session.
                if (!currentSession && event !== "SIGNED_OUT") {
                    if (!currentUserRef.current) setLoading(false);
                    return;
                }

                const eventGeneration = ++authEventGenerationRef.current;
                if (signOutTimer !== null) window.clearTimeout(signOutTimer);

                if (currentSession) {
                    if (
                        event === "TOKEN_REFRESHED" &&
                        currentUserRef.current?.id === currentSession.user.id
                    ) {
                        // Supabase has already persisted the new token. Keep it
                        // current without reloading the same profile (whose
                        // authenticated query can call getSession again).
                        setSession(currentSession);
                        setLoading(false);
                    } else {
                        adoptSession(currentSession);
                    }
                } else {
                    // Never call another auth method while Supabase is still
                    // dispatching onAuthStateChange; it shares the auth lock.
                    // Verify storage just after the callback returns so a stale
                    // cross-tab event cannot erase a freshly persisted login.
                    signOutTimer = window.setTimeout(() => {
                        if (!active || eventGeneration !== authEventGenerationRef.current) return;
                        void supabase.auth.getSession().then(({ data, error }) => {
                            // A newer login/refresh may have completed while this
                            // storage read was pending. Its result wins, even if
                            // this older read now resolves to null.
                            if (!active || eventGeneration !== authEventGenerationRef.current) return;
                            if (error) throw error;
                            if (data.session) {
                                adoptSession(data.session);
                                return;
                            }

                            setSession(null);
                            setUser(null);
                            currentUserRef.current = null;
                            setProfile(null);
                            setLoading(false);
                        }).catch((error) => {
                            console.warn("[Auth] Sign-out reconciliation failed:", error);
                        });
                    }, 150);
                }
            }
        );

        const handleProfileReady = (event: Event) => {
            const profileEvent = event as CustomEvent<{ userId?: string }>;
            const currentUser = currentUserRef.current;
            if (currentUser?.id === profileEvent.detail?.userId) {
                void loadProfile(currentUser);
            }
        };

        window.addEventListener(AUTH_PROFILE_READY_EVENT, handleProfileReady);

        return () => {
            active = false;
            if (signOutTimer !== null) window.clearTimeout(signOutTimer);
            window.removeEventListener(AUTH_PROFILE_READY_EVENT, handleProfileReady);
            subscription.unsubscribe();
        };
    }, [adoptSession, loadProfile]);

    const signOut = useCallback(async () => {
        const { error } = await supabase.auth.signOut();
        if (error) throw error;
        // The SIGNED_OUT listener owns reconciliation. An unconditional clear
        // here could overwrite a subsequent login while signOut was awaiting.
    }, []);

    return (
        <AuthContext.Provider
            value={{ user, session, profile, loading, reloadProfile, adoptSession, signOut }}
        >
            {children}
            {trialNotice && (
                <div role="status" className="fixed inset-x-4 bottom-5 z-[10000] mx-auto flex w-fit max-w-[92vw] items-center gap-4 rounded-2xl bg-[#172E42] px-5 py-3 text-sm text-white shadow-lg">
                    {trialNotice}
                    <button type="button" onClick={() => setTrialNotice("")} className="font-semibold underline">Dismiss</button>
                </div>
            )}
        </AuthContext.Provider>
    );
}

export function useAuth() {
    const context = useContext(AuthContext);
    if (context === undefined) {
        throw new Error("useAuth must be used within an AuthProvider");
    }
    return context;
}
