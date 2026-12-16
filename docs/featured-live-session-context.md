# Featured live session in Schedule

Schedule promotes the occupied live session with the highest `live_count` above the date groups. Candidates are privacy-filtered group sessions, active hosting windows, and 24/7 rooms. A room without a current hosting window can still be featured because it remains open for drop-in focus. Future and ended windows are excluded. Ties use session ID for stable ordering; a hosting-window card wins over the generic room card for the same room. When nobody is online, the featured block is omitted.

Selection uses `src/lib/featuredLiveSession.ts` and existing server counts refreshed by SessionsPage; no extra database subscriptions or requests. A local 15-second clock reevaluates start/end boundaries. The featured card is independent of the selected date. Its current occurrence is removed from the date groups; future occurrences stay in the schedule. The 24/7 tab remains unchanged.

UI: UnifiedSessionsLayout renders the existing SessionCard below the date filter and before date groups, with a small red live marker and the heading “Featured live session”.

Validation: `node --test tests/featuredLiveSession.test.mjs`; preview `/tests/browser/featured-live.html` uses mocked auth/API and demo sessions with 8, 3 and 0 online.
