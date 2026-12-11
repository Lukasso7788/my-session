# Unified Schedule handoff

The local worktree is C:/projects/mysession-schedule on codex/unified-schedule, based on main at 2ea12d09. The project-wide architecture map is docs/my-session-project-context.md.

MySession uses React, TypeScript and Vite, with React Router for navigation, Supabase for application data and LiveKit for rooms. SessionsPage owns fetching, privacy filtering, booking and joining. UnifiedSessionsLayout owns the tab display and date picker. Header and SessionTypeSwitcher provide navigation labels. Existing SessionCard handles group-session actions.

The default view at /sessions is Schedule. The 24/7 list lives at #infinite-rooms. Legacy #group-sessions and ?tab=group resolve to Schedule. Schedule combines group sessions with timed host bookings (session_bookings) and recurring host slots (infinite_room_host_slots). It excludes expired host windows and merges duplicates by room, host and start instant. Entries are sorted by time and grouped by browser-local date. Room access still flows through the existing join handler.

Local review URL is http://127.0.0.1:19249/sessions?preview=schedule. The Vite development-only query shows sample records. The plain /sessions route uses available backend data. Changes are local for review.
Hosted windows reuse SessionCard with a hostedTime range. The existing time column renders the range while the card retains the real infinite room identity and its normal actions.
Schedule cards use inSchedule to hide the duplicate group date and duration, show group time from 1024px, and move the 24/7 Host a time action into Options. Group booking continues to use the existing join-window rules. The date above each stack uses the original light pill styling and remains a semantic heading.
Schedule switcher uses two Vectorize SVG traces in public/icons. The first attachment supplies the white active icon and the second supplies the dark inactive icon. State selection remains in SessionTypeSwitcher.
Scheduled 24/7 cards now pass the booking owner profile into hostedTime. SessionCard uses it for the avatar and profile link, with its normal avatar placeholder when the image is absent. Room ownership and authorization continue using the real room record.
Only Schedule list cards suppress live participant avatars and occupancy numbers. Room details still show current attendance. Scheduled slot cards explicitly label the scheduled host. In Schedule details a hosting row displays a live dot only while its booked window is active and that host is present.
The Hosts directory uses the existing community_hosts response with a migration that includes public 24/7 host windows. The earliest future group session or booked 24/7 window wins. Completed 24/7 windows count with overlapping host attendance. Schedule cards omit the Scheduled host text while retaining the avatar.
The Hosts directory migration was applied to MySession Supabase and the directory RPC was checked against live data.

Mobile and tablet Schedule layout is based on production commit 38d0a26e. Below 1024px, SessionCard shows the shared SessionStageBar on a full-width row under the session information. Join fills the action row beside Options. Group sessions retain Book as the primary action before joining opens.

Below 1024px, Schedule cards put the start–end interval inline with the format under the title. The Infinite label and Details button are hidden at these widths. Clicking the card opens session details. At 1024px and above the time uses the leading column.
Below 1024px the avatar and metadata align on the same vertical center. Schedule titles are 1px smaller at each mobile breakpoint and the inline time uses 11px.
From 540px to 1023px, the Schedule card uses a two-column grid with actions centered to the right of the session metadata. The timeline spans both columns below. Below 540px the action row is stacked after the timeline.
The 540–1023px action placement uses the standard 24px horizontal padding on Join and Book.
Session Actions restores the shared outlined style for Edit, Pin/Unpin and Hide/Unhide, matching the earlier menu configuration.
Session Actions uses a 4px gap between buttons and within the link block. The local demo is /session-actions-preview.html when the preview fixture is present.
