import "./pricing.css";
import { PRODUCT_PLANS, type ProductPlan } from "../lib/productPlans";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Mic, Video, X } from "lucide-react";
import { Link, useLocation } from "react-router-dom";
import { PricingPlanCard } from "../components/PricingPlanCard";
import { supabase } from "../lib/supabase";

type BillingCycle = "monthly" | "yearly" | "lifetime";
type CheckoutPlan = "pro_monthly" | "pro_yearly" | "lifetime" | "india_upi_monthly";
type DisplayPrice = { amount: number; currency: string };
type PricingInfo = {
    region: "south_asia" | "default";
    prices: Partial<Record<CheckoutPlan, DisplayPrice | null>>;
};

const DONATION_LOGIN_URL = "/login?redirect=" + encodeURIComponent("/pricing?donate=1");
const hostingInputClass = "mt-1.5 block min-h-11 w-full min-w-0 rounded-xl border border-black/10 bg-white px-3 py-2 text-sm font-normal text-[#2F2F2F] outline-none focus:border-[#5286F6] focus:ring-2 focus:ring-[#5286F6]/20";
const PRICING_OPTIONS = [
    { value: "monthly", label: "Monthly" },
    { value: "yearly", label: "Yearly" },
    { value: "lifetime", label: "Lifetime" },
    { value: "donate", label: "Donate" },
] as const;

// Shown until the server answers (or if it cannot): the regular prices.
const FALLBACK_PRICES: Record<Exclude<CheckoutPlan, "india_upi_monthly">, DisplayPrice> = {
    pro_monthly: { amount: 10, currency: "usd" },
    pro_yearly: { amount: 96, currency: "usd" },
    lifetime: { amount: 300, currency: "usd" },
};

function formatPrice(price: DisplayPrice) {
    try {
        return new Intl.NumberFormat("en-US", {
            style: "currency",
            currency: price.currency.toUpperCase(),
            minimumFractionDigits: Number.isInteger(price.amount) ? 0 : 2,
            maximumFractionDigits: 2,
        }).format(price.amount);
    } catch {
        return `${price.amount} ${price.currency.toUpperCase()}`;
    }
}

export default function PricingPage() {
    const { search } = useLocation();
    const LIFETIME_TOTAL_SLOTS = 5;
    const LIFETIME_LEFT_SLOTS = 5;

    const [isLoggedIn, setIsLoggedIn] = useState<boolean>(false);
    const [checkingAuth, setCheckingAuth] = useState<boolean>(true);

    const [isUpgrading, setIsUpgrading] = useState<boolean>(false);
    const hostingPreview = import.meta.env.DEV && new URLSearchParams(search).get("preview") === "hosting";
    const [showHostingQuota, setShowHostingQuota] = useState(() => hostingPreview || new URLSearchParams(search).get("hosting") === "1");
    const [hostingPlaces, setHostingPlaces] = useState<number | null>(null);
    const [hostingStatus, setHostingStatus] = useState("");
    const [hostingBusy, setHostingBusy] = useState(false);

    useEffect(() => {
        if (!showHostingQuota) return;
        let current = true;
        void supabase.rpc("hosting_available_places").then(({ data, error }) => {
            if (current) setHostingPlaces(!error && typeof data === "number" ? data : null);
        });
        return () => { current = false; };
    }, [showHostingQuota]);

    const submitHostingApplication = async (event: React.FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        if (hostingPreview) return;
        if (hostingBusy) return;
        const form = new FormData(event.currentTarget);
        const start = new Date(String(form.get("start")));
        const end = new Date(String(form.get("end")));
        if (!(start.getTime() > Date.now() && end > start)) {
            setHostingStatus("Choose a future start time and a later end time.");
            return;
        }
        setHostingBusy(true);
        try {
            const { error } = await supabase.rpc("apply_for_hosting", {
                title: String(form.get("title")),
                starts_at: start.toISOString(),
                ends_at: end.toISOString(),
                camera: form.get("camera") === "yes",
                microphone: form.get("microphone") === "yes",
            });
            setHostingStatus(error?.code === "23505"
                ? "You already have an application on file."
                : error ? "Could not submit your application. Please try again."
                : "Application received. Temporary access lasts up to 24 hours while we review it.");
        } finally {
            setHostingBusy(false);
        }
    };
    const [checkoutLoadingPlan, setCheckoutLoadingPlan] = useState<CheckoutPlan | ProductPlan | null>(null);
    const [billingCycle, setBillingCycle] = useState<BillingCycle>("monthly");
    const [donationSelected, setDonationSelected] = useState(() => new URLSearchParams(search).get("donate") === "1");
    const [donationLoading, setDonationLoading] = useState(false);
    const [donationError, setDonationError] = useState("");
    const donationDialog = useRef<HTMLDialogElement>(null);

    const [statusMessage, setStatusMessage] = useState<string>("");
    const [errorMessage, setErrorMessage] = useState<string>("");
    const [pricing, setPricing] = useState<PricingInfo | null>(null);
    const [pricingLoaded, setPricingLoaded] = useState(false);

    useEffect(() => {
        const dialog = donationDialog.current;
        if (donationSelected && dialog && !dialog.open) dialog.showModal();
    }, [donationSelected]);

    // The server picks the prices for this visitor's region (South Asia pays
    // regional prices) and reads them from Stripe, so they match checkout.
    useEffect(() => {
        let cancelled = false;
        fetch("/api/billing/create-checkout-session", { method: "GET" })
            .then((response) => (response.ok ? response.json() : null))
            .then((data) => {
                if (!cancelled && data?.prices) setPricing(data as PricingInfo);
            })
            .catch(() => { })
            .finally(() => {
                if (!cancelled) setPricingLoaded(true);
            });
        return () => {
            cancelled = true;
        };
    }, []);

    const priceFor = useCallback(
        (plan: Exclude<CheckoutPlan, "india_upi_monthly">) =>
            pricing?.prices?.[plan] || FALLBACK_PRICES[plan],
        [pricing],
    );
    const monthlyPrice = priceFor("pro_monthly");
    const yearlyPrice = priceFor("pro_yearly");
    const lifetimePrice = priceFor("lifetime");
    const indiaUpiPrice = pricing?.prices?.india_upi_monthly || null;
    const yearlyAsMonthly = { amount: monthlyPrice.amount * 12, currency: monthlyPrice.currency };
    const yearlySavingPercent =
        yearlyAsMonthly.amount > 0 && yearlyPrice.currency === monthlyPrice.currency
            ? Math.round((1 - yearlyPrice.amount / yearlyAsMonthly.amount) * 100)
            : 0;
    const showPrice = (price: DisplayPrice) => (pricingLoaded ? formatPrice(price) : "…");

    useEffect(() => {
        let isMounted = true;

        async function loadAuth() {
            try {
                const {
                    data: { user },
                } = await supabase.auth.getUser();

                if (!isMounted) return;
                setIsLoggedIn(Boolean(user));
            } catch (err) {
                console.error("Failed to check auth:", err);
                if (!isMounted) return;
                setIsLoggedIn(false);
            } finally {
                if (!isMounted) return;
                setCheckingAuth(false);
            }
        }

        void loadAuth();

        const {
            data: { subscription },
        } = supabase.auth.onAuthStateChange((_event, session) => {
            setIsLoggedIn(Boolean(session?.user));
            setCheckingAuth(false);
        });

        return () => {
            isMounted = false;
            subscription.unsubscribe();
        };
    }, []);

    const handleStartFree = useCallback(() => {
        window.location.href = "/sessions";
    }, []);

    const startDonation = async () => {
        setDonationLoading(true);
        setDonationError("");
        try {
            const { data: { session } } = await supabase.auth.getSession();
            if (!session?.access_token) {
                window.location.assign(DONATION_LOGIN_URL);
                return;
            }

            const response = await fetch("/api/billing/create-checkout-session", {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    Authorization: `Bearer ${session.access_token}`,
                },
                body: JSON.stringify({ checkoutKind: "platform_donation" }),
            });
            if (response.status === 401) {
                window.location.assign(DONATION_LOGIN_URL);
                return;
            }
            if (!response.ok) throw new Error("Donation checkout unavailable");
            const { url } = await response.json();
            if (!url) throw new Error("Donation checkout unavailable");
            window.location.assign(url);
        } catch {
            setDonationError("Could not open Stripe Checkout. Please try again.");
            setDonationLoading(false);
        }
    };

    const startCheckout = useCallback(async (plan: CheckoutPlan | ProductPlan) => {
        try {
            setCheckoutLoadingPlan(plan);
            setErrorMessage("");
            setStatusMessage("");

            const {
                data: { session },
            } = await supabase.auth.getSession();

            const accessToken = session?.access_token;

            if (!accessToken) {
                window.location.href = `/login?redirect=${encodeURIComponent("/pricing")}`;
                return;
            }

            const response = await fetch("/api/billing/create-checkout-session", {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    Authorization: `Bearer ${accessToken}`,
                },
                body: JSON.stringify({ plan }),
            });

            const data = await response.json();

            if (!response.ok || !data?.url) {
                throw new Error(data?.error || "Failed to create checkout session");
            }

            setStatusMessage("Redirecting you to secure payment...");
            window.location.href = data.url;
        } catch (err) {
            console.error("startCheckout error:", err);
            setErrorMessage("Failed to start checkout. Please try again.");
        } finally {
            setCheckoutLoadingPlan(null);
        }
    }, []);

    const ensureCanCheckout = useCallback(() => {
        setErrorMessage("");
        setStatusMessage("");

        if (checkingAuth) {
            setErrorMessage("Still checking your account. Try again in a second.");
            return false;
        }

        if (!isLoggedIn) {
            window.location.href = "/login?redirect=/pricing";
            return false;
        }

        return true;
    }, [checkingAuth, isLoggedIn]);

    const handleUpgrade = useCallback(async () => {
        if (!ensureCanCheckout()) return;

        if (billingCycle === "lifetime" && LIFETIME_LEFT_SLOTS <= 0) {
            setErrorMessage("Lifetime access is currently sold out.");
            return;
        }

        setIsUpgrading(true);

        try {
            const planCode: CheckoutPlan =
                billingCycle === "monthly"
                    ? "pro_monthly"
                    : billingCycle === "yearly"
                        ? "pro_yearly"
                        : "lifetime";

            await startCheckout(planCode);
        } catch (err) {
            console.error("Unexpected upgrade error:", err);
            setErrorMessage("Unexpected error while starting the upgrade.");
        } finally {
            setIsUpgrading(false);
        }
    }, [LIFETIME_LEFT_SLOTS, billingCycle, ensureCanCheckout, startCheckout]);

    const handleIndiaUpiUpgrade = useCallback(async () => {
        if (!ensureCanCheckout()) return;

        setIsUpgrading(true);

        try {
            await startCheckout("india_upi_monthly");
        } catch (err) {
            console.error("Unexpected India UPI upgrade error:", err);
            setErrorMessage("Unexpected error while starting India UPI checkout.");
        } finally {
            setIsUpgrading(false);
        }
    }, [ensureCanCheckout, startCheckout]);

    const activeCard = useMemo(() => {
        if (billingCycle === "monthly") {
            return {
                title: "Pro Monthly",
                price: showPrice(monthlyPrice),
                subtitle: "Unlimited access to all formats",
                badge: "Recommended",
                highlights: [
                    "Unlimited sessions",
                    "Join and host without limits",
                    "All formats",
                    "Priority access to new features",
                ],
                ctaLabel: checkingAuth
                    ? "Checking account..."
                    : isUpgrading || checkoutLoadingPlan === "pro_monthly"
                        ? "Opening payment..."
                        : "Subscribe",
                footnote: "Cancel anytime",
            };
        }

        if (billingCycle === "yearly") {
            return {
                title: "Pro Yearly",
                price: showPrice(yearlyPrice),
                subtitle: "Unlimited access • billed yearly",
                badge: yearlySavingPercent > 0 ? `Save ${yearlySavingPercent}%` : "Best value",
                highlights: [
                    "Unlimited sessions",
                    "Join and host without limits",
                    "All formats",
                    "Priority access to new features",
                ],
                ctaLabel: checkingAuth
                    ? "Checking account..."
                    : isUpgrading || checkoutLoadingPlan === "pro_yearly"
                        ? "Opening payment..."
                        : "Subscribe",
                footnote: `Pay ${showPrice(yearlyPrice)}/year instead of ${showPrice(yearlyAsMonthly)}`,
            };
        }

        return {
            title: "Pro Lifetime",
            price: showPrice(lifetimePrice),
            subtitle: "MySession Pro · one-time payment",
            badge:
                LIFETIME_LEFT_SLOTS > 0
                    ? `${LIFETIME_LEFT_SLOTS}/${LIFETIME_TOTAL_SLOTS} left`
                    : "Sold out",
            highlights: [
                "One payment, lifetime MySession Pro access",
                "Unlimited sessions and hosting",
                "All formats",
                "Early supporter offer",
                `Only ${LIFETIME_TOTAL_SLOTS} spots available in this drop`,
            ],
            ctaLabel: checkingAuth
                ? "Checking account..."
                : isUpgrading || checkoutLoadingPlan === "lifetime"
                    ? "Opening payment..."
                    : LIFETIME_LEFT_SLOTS > 0
                        ? "Get Lifetime Access"
                        : "Sold out",
            footnote:
                LIFETIME_LEFT_SLOTS > 0
                    ? "Limited drop"
                    : "No spots left in this drop",
        };
    }, [LIFETIME_LEFT_SLOTS, billingCycle, checkingAuth, checkoutLoadingPlan, isUpgrading, monthlyPrice, yearlyPrice, lifetimePrice, yearlySavingPercent, yearlyAsMonthly, showPrice]);

    const indiaUpiLoading = checkoutLoadingPlan === "india_upi_monthly";

    return (
        <div className="min-h-[calc(100vh-80px)] bg-transparent text-[#0B1220]">
            <main className="mx-auto w-full max-w-[1280px] px-4 py-10 sm:px-6">
                <div className="text-center">
                    <h1 className="text-[34px] font-semibold tracking-[-0.03em] sm:text-[44px]">
                        Pricing that stays simple
                    </h1>
                    <p className="mt-3 text-[15px] text-black/60">
                        Start free. Upgrade when you want unlimited access.
                    </p>
                    <p className="mt-2 text-[14px] text-black/50">
                        Subscribe for unlimited access or apply to host MySession sessions.
                    </p>
                </div>

                <div className="mx-auto mt-8 w-full max-w-[760px] rounded-full border border-black/10 bg-white p-1">
                    <div className="grid grid-cols-4 gap-1" role="group" aria-label="Pricing options">
                        {PRICING_OPTIONS.map(({ value, label }) => {
                            const selected = donationSelected ? value === "donate" : value === billingCycle;
                            return (
                                <button
                                    key={value}
                                    type="button"
                                    aria-pressed={selected}
                                    aria-haspopup={value === "donate" ? "dialog" : undefined}
                                    className={`h-10 rounded-full text-sm font-medium transition ${selected
                                        ? "bg-black text-white"
                                        : "text-black/70 hover:bg-black/5"
                                    }`}
                                    onClick={() => {
                                        setDonationSelected(value === "donate");
                                        if (value !== "donate") setBillingCycle(value);
                                    }}
                                >
                                    {label}
                                </button>
                            );
                        })}
                    </div>
                </div>

                <div className={"ms-pricing-plans mt-8 grid gap-4 sm:grid-cols-2 " + (billingCycle === "lifetime" ? "" : "lg:grid-cols-4")}>
                    <PricingPlanCard
                        title="Free"
                        price="$0"
                        subtitle="21-day free trial"
                        badge="Starter"
                        highlights={[
                            "21 days of access from sign-up",
                            "Apply for complimentary Pro access as a host",
                            "Upgrade later when you want unlimited access",
                        ]}
                        ctaLabel="Start free"
                        ctaVariant="secondary"
                        footnote="No credit card"
                        onCta={handleStartFree}
                    />

                    <div data-featured={billingCycle === "monthly" ? "true" : undefined} className="ms-pricing-pro rounded-[22px] border border-black/10 bg-white p-5">
                        <PricingPlanCard
                            title={activeCard.title}
                            price={activeCard.price}
                            subtitle={activeCard.subtitle}
                            badge={activeCard.badge}
                            highlights={activeCard.highlights}
                            ctaLabel={activeCard.ctaLabel}
                            ctaVariant="primary"
                            footnote={activeCard.footnote}
                            onCta={handleUpgrade}
                        />

                        {billingCycle !== "lifetime" && (
                            <div className="mt-3">
                                <button
                                    type="button"
                                    aria-expanded={showHostingQuota}
                                    aria-controls="pricing-host-quota"
                                    onClick={() => setShowHostingQuota((value) => !value)}
                                    className="h-11 w-full rounded-2xl border border-black/10 px-4 text-sm font-semibold hover:bg-black/[0.04]"
                                >
                                    Host a Session
                                </button>
                                {showHostingQuota && (
                                    <div id="pricing-host-quota" className="mt-3 rounded-[22px] border border-black/10 bg-white p-4 text-[#2F2F2F] sm:p-5">
                                        <div className="flex items-start gap-3">
                                            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[#F4F4F4]">
                                                <img src="/icons/schedule-inactive.svg" alt="" className="h-5 w-5 object-contain" />
                                            </span>
                                            <div>
                                                <h3 className="text-lg font-semibold leading-tight">Apply for hosting</h3>
                                                <p className="mt-1 text-sm text-black/65">Host at least 15 hours per month to keep complimentary Pro access.</p>
                                            </div>
                                        </div>
                                        <p className="mt-3 rounded-xl bg-[#F4F6FA] px-3 py-2 text-sm font-semibold">{hostingPlaces === null ? "10 host places · availability unavailable" : `${hostingPlaces} of 10 host places available`}</p>
                                        {hostingPreview && <p className="mt-2 text-xs text-black/60">Local preview · application submission is disabled.</p>}
                                        {hostingPlaces === 0 ? <p className="mt-3 text-sm">All host places are currently filled.</p> : isLoggedIn || hostingPreview ? (
                                            <form onSubmit={submitHostingApplication} className="mt-4 grid gap-4 text-sm">
                                                <label className="font-medium">Session title
                                                    <input className={hostingInputClass} name="title" placeholder="e.g. Morning deep work" required maxLength={120} />
                                                </label>
                                                <fieldset className="min-w-0">
                                                    <legend className="font-semibold">When can you host?</legend>
                                                    <p className="mt-1 text-xs leading-relaxed text-black/65">Priority hours are 06:00–16:00 Kyiv time. Any time is welcome. Enter your local time below.</p>
                                                    <div className="mt-2 grid gap-3 min-[480px]:grid-cols-2">
                                                        <label className="min-w-0 font-medium">Starts <input className={hostingInputClass} name="start" type="datetime-local" required /></label>
                                                        <label className="min-w-0 font-medium">Ends <input className={hostingInputClass} name="end" type="datetime-local" required /></label>
                                                    </div>
                                                </fieldset>
                                                <div className="grid gap-3 min-[480px]:grid-cols-2">
                                                    {[
                                                        { name: "camera", question: "Can you host on camera?", Icon: Video },
                                                        { name: "microphone", question: "Do you have a microphone?", Icon: Mic },
                                                    ].map(({ name, question, Icon }) => (
                                                        <fieldset key={name} className="min-w-0 rounded-xl border border-black/10 px-3 pb-3">
                                                            <legend className="px-1 text-xs font-semibold"><span className="inline-flex items-center gap-1.5"><Icon size={14} aria-hidden="true" />{question}</span></legend>
                                                            <div className="mt-2 grid grid-cols-2 gap-2">
                                                                {["yes", "no"].map((value) => (
                                                                    <label key={value} className="cursor-pointer">
                                                                        <input type="radio" required name={name} value={value} className="peer sr-only" />
                                                                        <span className="grid min-h-9 place-items-center rounded-lg bg-[#F4F4F4] px-2 capitalize peer-checked:bg-[#2F2F2F] peer-checked:text-white peer-focus-visible:ring-2 peer-focus-visible:ring-[#5286F6]">{value}</span>
                                                                    </label>
                                                                ))}
                                                            </div>
                                                        </fieldset>
                                                    ))}
                                                </div>
                                                <button type="submit" disabled={hostingBusy || hostingPreview} className="min-h-11 rounded-full bg-[#2F2F2F] px-4 font-semibold text-white hover:bg-black disabled:opacity-50">{hostingBusy ? "Sending…" : "Send application"}</button>
                                            </form>
                                        ) : <Link className="mt-3 inline-block underline" to="/login?redirect=%2Fpricing">Sign in to apply</Link>}
                                        {hostingStatus && <p role="status" className="mt-3 text-sm">{hostingStatus}</p>}
                                    </div>
                                )}
                            </div>
                        )}

                        {pricing?.region === "south_asia" ? (
                            <p className="mt-3 text-center text-xs text-black/50">
                                Regional pricing for South Asia.
                            </p>
                        ) : null}

                        {billingCycle === "monthly" ? (
                            <details className="mt-3 rounded-xl border border-black/10 p-3 text-xs"><summary className="cursor-pointer font-medium">Pay with India UPI</summary><div className="pt-3">
                                <div className="flex items-start gap-3">
                                    <img
                                        src="/icons/flag-india.svg"
                                        alt="India"
                                        className="mt-0.5 h-6 w-6 rounded-full object-cover"
                                        onError={(event) => {
                                            event.currentTarget.style.display = "none";
                                        }}
                                    />
                                    <div className="min-w-0 flex-1">
                                        <div className="text-sm font-semibold text-black/85">
                                            India UPI option
                                        </div>
                                        <p className="mt-1 text-sm leading-relaxed text-black/60">
                                            Pay in INR with UPI. Same Pro Monthly access.
                                        </p>
                                    </div>
                                </div>

                                <button
                                    type="button"
                                    onClick={handleIndiaUpiUpgrade}
                                    disabled={checkingAuth || isUpgrading || indiaUpiLoading}
                                    className="mt-4 flex h-11 w-full items-center justify-center gap-2 rounded-2xl border border-black/10 bg-white px-4 text-sm font-semibold text-black transition hover:bg-black/[0.04] disabled:cursor-not-allowed disabled:opacity-60"
                                >
                                    <img
                                        src="/icons/flag-india.svg"
                                        alt=""
                                        className="h-5 w-5 rounded-full object-cover"
                                        onError={(event) => {
                                            event.currentTarget.style.display = "none";
                                        }}
                                    />
                                    {checkingAuth
                                        ? "Checking account..."
                                        : indiaUpiLoading
                                            ? "Opening UPI checkout..."
                                            : indiaUpiPrice
                                                ? `Upgrade India — ${formatPrice(indiaUpiPrice)}/month`
                                                : "Upgrade India with UPI"}
                                </button>

                                <p className="mt-3 text-center text-xs text-black/45">
                                    Best for users in India who prefer UPI payments.
                                </p>
                            </div></details>
                        ) : null}
                    </div>

                    {billingCycle !== "lifetime" && (Object.entries(PRODUCT_PLANS) as [ProductPlan, typeof PRODUCT_PLANS[ProductPlan]][]).map(([code, plan]) => (
                        <PricingPlanCard key={code}
                            title={plan.name}
                            price={billingCycle === "monthly" ? "$" + plan.amountUsd : "—"}
                            subtitle={billingCycle === "monthly" ? "Billed monthly" : "Annual pricing to be confirmed"}
                            highlights={[...plan.benefits]}
                            ctaLabel={billingCycle === "monthly" ? "Get " + plan.name : "Annual plan coming soon"}
                            footnote={billingCycle === "monthly" ? "Cancel anytime" : "Yearly price pending"}
                            onCta={billingCycle === "monthly" ? () => {
                                if (ensureCanCheckout() && !checkoutLoadingPlan) void startCheckout(code);
                            } : undefined}
                        />
                    ))}
                </div>

                {(statusMessage || errorMessage) && (
                    <div className="mt-8 rounded-[24px] border border-black/10 bg-white p-5">
                        <div className="text-sm font-medium">Billing status</div>

                        <p className="mt-2 text-sm text-black/60">
                            Clicking upgrade will open secure checkout for your selected plan.
                        </p>

                        {statusMessage ? (
                            <div className="mt-3 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
                                {statusMessage}
                            </div>
                        ) : null}

                        {errorMessage ? (
                            <div className="mt-3 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                                {errorMessage}
                            </div>
                        ) : null}

                        {!isLoggedIn && !checkingAuth ? (
                            <div className="mt-3 text-sm text-black/60">
                                You’ll be asked to log in before starting checkout.
                            </div>
                        ) : null}
                    </div>
                )}

                <dialog
                    ref={donationDialog}
                    aria-labelledby="donation-title"
                    aria-describedby="donation-description"
                    onClose={() => {
                        setDonationSelected(false);
                        setDonationError("");
                    }}
                    className="m-auto max-h-[90dvh] w-[calc(100%_-_2rem)] max-w-md overflow-y-auto rounded-[24px] border border-black/10 bg-white p-6 text-[#0B1220] shadow-xl backdrop:bg-black/40"
                >
                    <div className="flex items-center justify-between gap-4">
                        <h2 id="donation-title" className="text-xl font-semibold tracking-[-0.02em]">
                            Support MySession
                        </h2>
                        <button
                            type="button"
                            aria-label="Close donation dialog"
                            onClick={() => donationDialog.current?.close()}
                            className="inline-flex size-10 shrink-0 items-center justify-center rounded-full text-black/70 hover:bg-black/5"
                        >
                            <X size={18} aria-hidden="true" />
                        </button>
                    </div>
                    <p id="donation-description" className="mt-2 text-sm leading-relaxed text-black/70">
                        Donate an amount of your choice. Your donation is linked to your MySession account.
                        We review donations individually for perks like exclusive previews of new features,
                        priority consideration for feedback, or credit toward a period of Pro access.
                    </p>
                    {donationError && <p role="alert" className="mt-3 text-sm text-red-700">{donationError}</p>}
                    <button
                        type="button"
                        onClick={() => void startDonation()}
                        disabled={checkingAuth || donationLoading}
                        className="mt-5 inline-flex min-h-11 items-center justify-center rounded-full bg-black px-5 text-sm font-semibold text-white transition hover:bg-black/80 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-black disabled:opacity-60"
                    >
                        {donationLoading ? "Opening checkout…" : isLoggedIn || checkingAuth ? "Continue to Stripe" : "Sign in to donate"}
                    </button>
                </dialog>

                <div className="mt-10 rounded-2xl border border-black/10 bg-white/85 p-6 shadow-sm sm:p-8">
                    <h2 className="text-[18px] font-semibold tracking-[-0.01em]">
                        Payment and service information
                    </h2>

                    <div className="mt-6 grid gap-6 text-[14px] leading-relaxed text-black/80 md:grid-cols-2">
                        <section>
                            <h3 className="text-[16px] font-semibold text-black/85">
                                Payment methods
                            </h3>
                            <p className="mt-2">
                                Payments for paid plans are processed online. Available payment
                                methods are shown during checkout and may include bank card
                                payments, UPI for eligible India payments, and other supported
                                payment methods via supported payment providers.
                            </p>
                        </section>

                        <section>
                            <h3 className="text-[16px] font-semibold text-black/85">
                                Delivery of the service
                            </h3>
                            <p className="mt-2">
                                MySession is a digital online service. No physical delivery applies.
                                Access to paid features is provided through your account and the
                                MySession website after successful payment.
                            </p>
                        </section>

                        <section>
                            <h3 className="text-[16px] font-semibold text-black/85">
                                Subscription and cancellation
                            </h3>
                            <p className="mt-2">
                                Paid access may be offered as a recurring subscription or another
                                digital plan format shown at checkout. You can request cancellation
                                by contacting support. Cancellation stops future charges, while the
                                current paid period remains available unless a refund is approved.
                            </p>
                        </section>

                        <section>
                            <h3 className="text-[16px] font-semibold text-black/85">
                                Refunds
                            </h3>
                            <p className="mt-2">
                                Refund requests are handled according to the{" "}
                                <Link
                                    to="/refund-policy"
                                    className="underline underline-offset-2 hover:opacity-80"
                                >
                                    Refund Policy
                                </Link>
                                .
                            </p>
                        </section>
                    </div>

                    <div className="mt-6 rounded-2xl border border-black/10 bg-black/[0.03] p-4">
                        <div className="text-sm font-medium">Legal pages</div>
                        <div className="mt-3 flex flex-wrap gap-3 text-sm">
                            <Link
                                to="/terms"
                                className="rounded-xl border border-black/10 bg-white px-3 py-2 transition hover:bg-black/[0.03]"
                            >
                                Terms and Conditions
                            </Link>
                            <Link
                                to="/refund-policy"
                                className="rounded-xl border border-black/10 bg-white px-3 py-2 transition hover:bg-black/[0.03]"
                            >
                                Refund Policy
                            </Link>
                            <Link
                                to="/privacy"
                                className="rounded-xl border border-black/10 bg-white px-3 py-2 transition hover:bg-black/[0.03]"
                            >
                                Privacy Policy
                            </Link>
                            <Link
                                to="/contact"
                                className="rounded-xl border border-black/10 bg-white px-3 py-2 transition hover:bg-black/[0.03]"
                            >
                                Contact information
                            </Link>
                        </div>
                    </div>
                </div>

                <div className="mt-10 rounded-[28px] border border-black/10 bg-white p-6">
                    <h2 className="text-[18px] font-semibold tracking-[-0.01em]">FAQ</h2>

                    <div className="mt-4 grid gap-4 md:grid-cols-2">
                        <div>
                            <div className="text-sm font-medium">What is included on Free?</div>
                            <p className="mt-1 text-sm text-black/60">
                                You can get started for free. Pro includes unlimited joining and hosting.
                                MySession also reserves 10 complimentary Pro places for approved hosts.
                            </p>
                        </div>

                        <div>
                            <div className="text-sm font-medium">
                                Can I try MySession before paying?
                            </div>
                            <p className="mt-1 text-sm text-black/60">
                                Yes. You can get started without a credit card and subscribe whenever
                                you want unlimited access.
                            </p>
                        </div>

                        <div>
                            <div className="text-sm font-medium">
                                How does billing work right now?
                            </div>
                            <p className="mt-1 text-sm text-black/60">
                                Clicking upgrade opens secure checkout for the selected plan.
                            </p>
                        </div>

                        <div>
                            <div className="text-sm font-medium">
                                How does Lifetime work?
                            </div>
                            <p className="mt-1 text-sm text-black/60">
                                Lifetime is a limited early supporter offer with a fixed number of
                                spots in the current drop.
                            </p>
                        </div>
                    </div>
                </div>
            </main>
        </div>
    );
}
