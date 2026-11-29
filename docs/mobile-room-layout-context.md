# MySession mobile room preview

Revision: the fixture fills the phone viewport and reproduces the room's original 1, 2, One line and close controls. Compact gallery tasks have an extra 6 px below the task line before the name. The room switcher itself is unchanged.

The local preview is set to 360 px. The 360×800 screenshot was checked for the two-row header, compact tiles, layout selector, Tasks and unread Chat badge. Preview fixtures and screenshots are local review files.

Compact typography is scoped to the mobile two-column gallery. One-column and One line bypass the narrow tile styles even when their cards are narrow. Two-column avatars are centered in the space above the task and name.

The [project architecture](my-session-project-context.md) covers MySession's React/Vite frontend, Supabase identity, database and realtime, Vercel endpoints and LiveKit room stack. The regular room is `src/pages/RoomPageLiveKit.tsx`. The Android APK loads this web UI. A future website deployment is enough for these layout changes.

- `src/components/RoomTopBar.tsx` groups the mobile/tablet title, count and actions in the first row, and the timer, stage timeline and optional edit control in the second row. The desktop layout still uses its existing controls.
- `src/pages/livekit/VideoTileLiveKitLegacy.tsx` and `mobileVideoTile.css` compact gallery tiles only on mobile when the gallery cell itself is at most 255px wide. Avatars, highlighted tasks and captions occupy separate areas. Wide single-column tiles and screen-share tiles use their regular layout.
- `src/pages/livekit/LiveKitBottomBarLegacy.tsx` renders Chat and Tasks directly in React on phone widths. Chat reflects the live unread prop, Tasks uses the existing SVG as a theme-colored mask, and the mobile More menu still proxies the existing Screen share and Voice controls.

Local demo: `http://127.0.0.1:19245/mobile-room-local-preview.html`, using `mobile-room-local-preview.tsx`. This fixture renders the actual layout components with sample room data and no LiveKit connection. Use the layout selector and the chat fixture's Simulate new message action. The earlier 390px Chromium test measured a 70px two-row header and confirmed the layout switch, Tasks asset, unread count 2→3 and clearing on Chat open. Vite build checked. Worktree: `C:/projects/mysession-mac-web-release`.
