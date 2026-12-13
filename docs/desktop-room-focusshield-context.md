# MySession Desktop room integration

Full site architecture: [my-session-project-context.md](./my-session-project-context.md). Desktop architecture and packaging: [HANDOFF.md](../desktop/HANDOFF.md). FocusShield native source: C:/Users/misha/Documents/Codex/2026-11-19/focus-shield, desktop/electron.

MySession Desktop uses the mainline room Web Speech Recognition flow. The separate experimental local-voice worktree is not included in the mainline desktop package. The new sandboxed preload exposes only the room FocusShield command channel. The Electron main process verifies the sender and forwards validated commands to the existing loopback companion on port 43117. The companion rejects browser-origin requests, validates the Supabase bearer token with the fixed production Auth service, verifies the same connected account, and checks its product access. Tokens are not persisted by the room integration.

TasksPanel shows a desktop-only AI Assistant control. A selected incomplete task starts the existing FocusShield coach with default distraction reminders for 25 minutes. Stop affects only a coach session launched through this integration. Standalone paid FocusShield and paid Premium are eligible. The room footer adds an independently scrollable secondary control group with a FocusShield control that starts a saved block list for 25 minutes or opens native settings. The website FocusShield page remains available.

The local /room-focusshield-preview.html uses the actual shared controls with a simulated Desktop companion and test tasks. It does not start native monitoring or blocking. Real use requires separately built MySession Desktop and FocusShield companion updates, a connected account on both sides, and FocusShield's installed local AI engine. No releases or installers were published.
The room preview uses RoomTopBar, the actual TasksPanel with local sample rows, and LiveKitBottomBar. The FocusShield SVG mask is white when idle and #2F2F2F on the white selected button. The secondary controls have a bounded horizontal scroll area.
Assistant is located beside My Tasks. The standalone FocusShield room panel lets the user choose specific saved-list websites, pages and apps; the companion intersects the requested items with the current saved list. Desktop controls hide the scrollbar and provide left/right buttons only when scrolling is needed.

### Room panel and controls

FocusShield now uses the existing RoomPageLiveKit right-panel state and shell. The desktop-only action opens the same slot as Chat or Tasks. The companion app owns saved lists and native settings through the existing authenticated bridge. The room exposes separate app and website selection and the native 25m, 50m, 2h, 4h and 8h presets, and Open all FocusShield settings opens the companion window. The full companion settings UI is not embedded in the room.

The directional buttons use the original Lucide ChevronLeft and ChevronRight. The FocusShield control uses the companion desktop assets/brand/focusshield-mark.png and tints it with a mask.


The duration travels through the desktop bridge to the companion, which validates the presets and reports the actual duration. Older companions default to 25 minutes. Full settings such as locked mode, list management, running and installed app discovery, and website categories remain in the native companion window.

### Desktop AI panel and subscription gate
RoomPageLiveKit adds the AI panel placeholder; LiveKitBottomBarLegacy exposes it inside the arrow-scrollable Desktop control row. The toolbar FocusShield mask uses the companion brand mark. RoomFocusShield uses the authenticated companion status to show either available controls or the plan CTA. The companion reports FocusShield access independently of Assistant eligibility, which accepts FocusShield and Premium. Stripe product checkout offers a 14-day first-time standalone FocusShield trial based on prior product subscriptions. The preview uses simulated status via access=locked. Native packaging and live checkout remain unverified.

### Room blocking editor
The room can combine checked saved-list entries with custom domains, URLs and executables, save a new list, and start an optionally locked session with a custom duration of 1–1440 minutes. MySession passes bounded inputs through Electron IPC. FocusShield companion main f3c6679 verifies the account and entitlement, then reuses its native policy sanitizer, saved-list sync and blocker. Recurring schedules, app discovery, category browsing and locked cancellation remain in the companion. The desktop-only Assistant links to the download and explains the AI package installation.
The desktop-only AI Assistant button in My Tasks uses public/icons/room-ai-assistant.svg, traced from the supplied artwork with Vectorize. The alpha mask inherits the foreground color.
RoomAIPanel is shared by RoomPageLiveKit and the local fixture. Open room-focusshield-preview.html?panel=ai to show the placeholder directly. It uses the new Vectorize mask and the existing Desktop side-panel slot.
The My Tasks AI advice hint uses its original Lucide Sparkles icon.
Both room panels show their icons in the header. Locked mode is an accessible switch, and the FocusShield panel no longer includes the Open all FocusShield settings CTA.
Windows 0.5.7 published by workflow 49063500755. Download SHA-512 matched latest.yml. Website download pointer pushed in b4dea6f8. Local silent installer launched and is awaiting Windows UAC approval. Companion schedule change bd89730 requires a matching FocusShield build.
RoomFocusShield keeps its native select and renders a decorative chevron with a 12px right inset plus 36px reserved text padding.
Saved-list inset published to main in 556803df6a2e35183f234e4bb26036562834e95b. The 0.5.7 Windows download pointer deployment was successful. This follow-up only changes the hosted room UI.
Room panel contrast uses explicit light and dark foreground colors for labels and secondary copy. Selected filters use a deeper blue with white text. The AI Assistant popover uses the matching dark surface.
Room panel contrast pushed to main in f0e278e22cafd9d98d8bf2d78993b083d93a3588.
Installed FocusShield 0.4.31 answered HTTP 404 at the authenticated room endpoint on port 43117. The current companion source includes that endpoint and builds as 0.4.33. Local changes distinguish an outdated companion from an unreachable companion.
Side panel theme fix 3b8b8d0578022235f002ca7450dd537d0ad6f622 passes sidePanelTheme explicitly to RoomAIPanel and RoomFocusShield and applies foregrounds independently of the outer room theme. Vite build passed. Local FocusShield installer 0.4.33 built and launched, with Windows elevation pending and running listener still returning 404.
Light panel follow-up 78bedf489ed610b5c402d8ee60dfbd8c7755fc2c scopes text and placeholder colors to the actual light AI and FocusShield side-panel DOM, overriding inherited room styles.
Local MySession Windows build 0.5.8 used the existing desktop source plus the local companion-version diagnostic. npm ci and desktop tests passed. NSIS installer is in TEMP/mysession-desktop-058. Installation started for all users and Windows elevation is pending. Installed executable was still 0.5.7 at the time of verification.
Windows Desktop requests Electron dark native chrome while respecting Windows high contrast. The room offers the companion app presets and website catalog, toggled into the existing custom targets. Running and installed app discovery uses newly authenticated commands; upgrade FocusShield to 0.4.34 for those commands.
