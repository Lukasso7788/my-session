import { isValidElement, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { SessionsDateFilter } from "./SessionsDateFilter";
import { SessionTypeSwitcher } from "./SessionTypeSwitcher";

const SECTION_LINKS = [
  { id: "group" as const, href: "#schedule", label: "Schedule" },
  { id: "infinite" as const, href: "#infinite-rooms", label: "24/7 sessions" },
];

const FULL_SWITCHER_HEIGHT = 72;
const COMPACT_SWITCHER_HEIGHT = 44;
const SWITCHER_BOTTOM_MARGIN = 24;

type Props = {
  infiniteRoomsIntro: ReactNode;
  alwaysOpenCards: ReactNode[];
  featuredLiveCard?: ReactNode;
  scheduledGroups: {
    key: string;
    label: string;
    pretty: string;
    cards: ReactNode[];
    openTimes?: ReactNode;
  }[];
  dateFilter: string | null;
  liveCounts: Partial<Record<"group" | "infinite", number>>;
  /** Signed-out visitors see live head counts blurred. */
  blurLiveCounts?: boolean;
  onSectionChange: (section: "group" | "infinite") => void;
  toolbar?: ReactNode;
  schedulePreviewContent?: ReactNode;
  emptyAction: ReactNode;
  onDateChange: (value: string | null) => void;
  isLoading: boolean;
  error: string | null;
  onRetry: () => void;
};

/** Cards joined into one block: inner corners square, neighbouring borders shared (see index.css). */
function SessionCardStack({ cards }: { cards: ReactNode[] }) {
  return (
    <div className="session-card-stack">
      {cards.map((card, index) => (
        <div key={isValidElement(card) && card.key != null ? card.key : index} className="session-card-stack-item">
          {card}
        </div>
      ))}
    </div>
  );
}

export default function UnifiedSessionsLayout({
  infiniteRoomsIntro,
  alwaysOpenCards,
  featuredLiveCard,
  scheduledGroups,
  dateFilter,
  liveCounts,
  blurLiveCounts = false,
  onSectionChange,
  toolbar,
  schedulePreviewContent,
  emptyAction,
  onDateChange,
  isLoading,
  error,
  onRetry,
}: Props) {
  const location = useLocation();
  const navigate = useNavigate();
  const activeSection = location.hash === "#infinite-rooms" ||
    (!location.hash && new URLSearchParams(location.search).get("tab") === "infinite")
    ? "infinite" : "group";
  const [isSwitcherSticky, setIsSwitcherSticky] = useState(false);
  const switcherSentinelRef = useRef<HTMLDivElement | null>(null);
  const [headerHeight, setHeaderHeight] = useState(80);
  const hasSessions = !!featuredLiveCard || alwaysOpenCards.length > 0 || scheduledGroups.some((group) => group.cards.length > 0);

  useLayoutEffect(() => {
    const header = document.querySelector("header");
    const measure = () => {
      setHeaderHeight(header?.getBoundingClientRect().height || 0);
    };
    measure();
    const observer = new ResizeObserver(measure);
    if (header) observer.observe(header);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    let frame = 0;
    const updateScrollState = () => {
      frame = 0;
      const sentinel = switcherSentinelRef.current;
      if (sentinel) {
        setIsSwitcherSticky(sentinel.getBoundingClientRect().top <= headerHeight);
      }
    };
    const onScroll = () => {
      if (!frame) frame = window.requestAnimationFrame(updateScrollState);
    };
    updateScrollState();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, [headerHeight]);

  useEffect(() => {
    onSectionChange(activeSection);
  }, [activeSection, onSectionChange]);

  const goToSection = (section: "infinite" | "group" | "one-on-one") => {
    if (section === "one-on-one" || section === activeSection) return;
    const hash = section === "group" ? "#schedule" : "#infinite-rooms";
    const params = new URLSearchParams(location.search);
    params.delete("tab");
    navigate({ pathname: "/sessions", search: params.toString(), hash }, { replace: true });
  };

  return (
    <div className="min-h-screen bg-white text-brandBlack font-inter">
      <main className="w-full px-3 md:px-6 lg:px-10 pb-12">
        <div className="text-center pt-[100px] pb-[50px]">
          <h1 className="text-[24px] md:text-[28px] xl:text-[36px] font-normal leading-tight mx-auto">
            Join a focus session to stay accountable
          </h1>
        </div>

        {activeSection === "infinite" && infiniteRoomsIntro}

        <div ref={switcherSentinelRef} aria-hidden="true" />
        <nav
          aria-label="Session sections"
          className="session-section-nav sticky z-20 -mx-3 flex justify-center bg-white/95 px-3 py-2 backdrop-blur-sm md:-mx-6 md:px-6 lg:-mx-10 lg:px-10"
          style={{
            top: headerHeight,
            // Keep the same flow footprint when the sticky controls shrink.
            marginBottom: SWITCHER_BOTTOM_MARGIN + (isSwitcherSticky ? FULL_SWITCHER_HEIGHT - COMPACT_SWITCHER_HEIGHT : 0),
          }}
        >
          <SessionTypeSwitcher
            compact={isSwitcherSticky}
            value={activeSection}
            onChange={goToSection}
            sectionLinks={SECTION_LINKS}
            liveCounts={liveCounts}
            blurLiveCounts={blurLiveCounts}
          />
        </nav>

        {toolbar}

        <div className="px-1 py-3 md:p-8">
          {isLoading && !hasSessions ? (
            <div className="text-center py-12" role="status">
              <div className="inline-block animate-spin rounded-full h-8 w-8 border-b-2 border-brandBlack" />
              <p className="mt-4 text-[13px] text-[#606060]">Loading sessions...</p>
            </div>
          ) : error && !hasSessions ? (
            <div className="flex flex-col items-center justify-center py-12 px-4 text-center">
              <div className="text-[16px] font-semibold text-brandBlack">Couldn't load sessions</div>
              <p className="mt-2 max-w-[420px] text-[13px] leading-relaxed text-[#606060]">
                {error}
              </p>
              <button
                type="button"
                onClick={onRetry}
                className="mt-5 rounded-full bg-[#111827] px-5 py-2.5 text-[13px] font-semibold text-white transition hover:opacity-90"
              >
                Try again
              </button>
            </div>
          ) : (
            <div className="space-y-10 md:space-y-12">
              {activeSection === "infinite" ? (
              <section aria-labelledby="always-open-heading">
                {alwaysOpenCards.length > 0 ? (
                  <SessionCardStack cards={alwaysOpenCards} />
                ) : (
                  <p className="py-8 text-center text-sm text-[#606060]">No 24/7 rooms available right now.</p>
                )}
              </section>

               ) : (
              <section aria-labelledby="scheduled-sessions-heading">
                <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <img src="/icons/group-active-black.svg" className="h-6 w-6" alt="" />
                    <h2 id="scheduled-sessions-heading" className="text-[20px] sm:text-[24px] font-semibold">
                      Schedule
                    </h2>
                  </div>
                  <span className="text-[13px] text-[#606060]">Group sessions and hosted times in 24/7 rooms</span>
                </div>
                <div className="mb-6 w-full">
                  <SessionsDateFilter value={dateFilter} onChange={onDateChange} weeksAhead={3} />
                </div>

                {featuredLiveCard && (
                  <section aria-labelledby="featured-live-heading" className="mb-8 md:mb-10">
                    <div className="mb-4 flex items-center gap-2">
                      <span aria-hidden className="h-2 w-2 rounded-full bg-[#EF4444]" />
                      <h3 id="featured-live-heading" className="text-[14px] font-semibold text-[#2F2F2F]">Featured live session</h3>
                      <span className="text-[12px] text-[#777]">Most people focusing now</span>
                    </div>
                    <SessionCardStack cards={[featuredLiveCard]} />
                  </section>
                )}

                {schedulePreviewContent ?? (scheduledGroups.length > 0 ? (
                  <div className="space-y-8 md:space-y-10">
                    {scheduledGroups.map((group) => (
                      <section key={group.key} aria-label={`${group.label}, ${group.pretty}`}>
                        <div className="flex items-center gap-3 mb-4 md:mb-5">
                          <h3 className="inline-flex items-center gap-2 rounded-full border border-[#DBD8D8] bg-[#F8F8F8] px-4 py-2">
                            <span className="text-[11px] uppercase tracking-[0.12em] font-semibold text-[#606060]">
                              {group.label}
                            </span>
                            <span className="text-[#BDBDBD]">•</span>
                            <span className="text-[13px] font-semibold text-brandBlack">{group.pretty}</span>
                          </h3>
                          <div className="hidden sm:block h-px flex-1 bg-[#EAEAEA]" />
                          <div className="hidden md:inline-flex items-center rounded-full border border-[#EAEAEA] bg-white px-3 py-1 text-[12px] text-[#606060]">
                            {group.cards.length} {group.cards.length === 1 ? "session" : "sessions"}
                          </div>
                        </div>
                        {group.cards.length > 0 && <SessionCardStack cards={group.cards} />}
                        {group.openTimes}
                      </section>
                    ))}
                  </div>
                ) : !featuredLiveCard ? (
                  <div className="rounded-[24px] px-3 py-3 md:border md:border-[#DBD8D8] md:p-8">
                    <div className="p-2 text-center">
                      <p className="mb-4 text-sm text-slate-600">
                        No scheduled sessions or hosted times {dateFilter ? "for this date" : "available"}
                      </p>
                      {emptyAction}
                    </div>
                  </div>
                ) : null)}
              </section>
              )}
            </div>
          )}
        </div>

      </main>

    </div>
  );
}


