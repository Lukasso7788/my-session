# Room reconnect design РІР‚вЂќ handoff

Full project architecture and technical context: [my-session-project-context.md](./my-session-project-context.md).

Working checkout: C:/projects/mysession-mac-web-release. The ambient music-personal-dark worktree is stale; do not reset or overwrite its work.

MySession is a React/TypeScript/Vite web application. RoomPageLiveKit.tsx owns LiveKit room lifecycle, background recovery, local media restore and retry state. The reconnect overlay uses mobileMediaRestoreOpen, mobileRestoreMode, mobileMediaRestoreBusy, frozenLocalVideoFrame, isLight. Existing restore/rejoin, dismiss, refresh and debug handlers are unchanged.

New presentational shell: src/components/RoomReconnectCard.tsx and .css. RoomPageLiveKit replaces its inline card wrapper and green-circle emoji with this shell; children retain original state-dependent messages and action handlers. Both light and dark themes are supported. Accent #5286F6, restrained border, no shadow, reduced-motion-aware status pulse. SVG rendered through CSS mask for accent coloring.

Icon: public/icons/connection-recovery.svg, downloaded from https://www.svgrepo.com/svg/83883/wifi-signal (CC0, uploader SVG Repo). Source download https://www.svgrepo.com/download/83883/wifi-signal.svg. Keep source and license record with asset.

Local isolated preview: reconnect-local-preview.html + .tsx at http://127.0.0.1:19245/reconnect-local-preview.html. Uses the actual shell; preview buttons switch theme and automatic/action-required state. Preview does not connect to LiveKit or invoke real reconnect handlers. Run npm run dev -- --host 127.0.0.1 --port 19245.

Validation: npx vite build --outDir .reconnect-build succeeded (3094 modules); existing bundle-size and browsers-data warnings. Visually checked dark preview in in-app browser. Actual connection loss/network recovery not simulated. No production deployment or commit/push in this task.

Other existing uncommitted mobile/PiP changes and preview fixtures predate this task; preserve them and keep separate. Do not commit .reconnect-build output.

Compact revision: removed duplicated status line; shortened all recovery messages, 360px max width, 20px padding, 44px icon container, 38px primary action. Secondary actions share a row. Filled icon now https://www.svgrepo.com/svg/168900/wifi (Filled Smart Home, CC0). Preview shares updated messages. Recovery handlers preserved.

Latest icon revision: replaced router with Wi-Fi Connection Refreshing Sign from https://www.svgrepo.com/svg/163781/wifi-connection-refreshing-sign. Existing compact layout unchanged. Source SVG downloaded from SVG Repo; rendered as accent-blue mask.

Animation revision: CSS-only 2.4s ease-in-out opacity/scale pulse on the existing filled SVG mask, plus a faint expanding outline halo via ::before. No layout animation or JavaScript timers. Only rendered while reconnect overlay is visible; prefers-reduced-motion disables both effects. Compact card dimensions and reconnect handlers unchanged.

Current animation/icon: replaced Wi-Fi illustration with filled Refresh Fill https://www.svgrepo.com/svg/346256/refresh-fill (CC0). Uses continuous 3s linear CSS rotation, transform only. Prior pulse/halo removed; reduced-motion disables rotation. Compact layout preserved.


Current approved direction: connection-specific filled Wi-Fi signal, SVG Repo https://www.svgrepo.com/svg/133468/full-wifi-signal (CC0). Source public/icons/connection-recovery.svg; exact source paths inlined in RoomReconnectCard.tsx to animate bands independently. Staggered 2s opacity animation, no rotation. Reduced-motion shows static icon. Layout/recovery behavior unchanged.

Latest revision: filled chain-link connection icon https://www.svgrepo.com/svg/364627/link-simple-fill; CSS mask with gentle 2.4s pulse, reduced-motion supported. Secondary actions now equal-width 32px buttons with soft borders/fill, light/dark hover and focus states. Consolidated CSS replaces superseded overrides. Card remains 360px max, compact single-line copy; original handlers untouched.

Room styling revision: matched LiveKit room controls palette (#1B1B1B card, #2F2F2F secondary controls, #5286F6 accent; light #F3F1F1), 24px card radius, 12px button radius, soft borders and no shadows. Preserved compact arrangement, filled link icon and pulse. Visual preview verified; no reconnect behavior change.

Borderless revision: removed card and secondary button borders while retaining filled surfaces/hover/focus states. User-supplied icon traced with Vectorize (revision 6859ff5f469546bda04909183b783890), single black color, transparent, trim enabled. SVG saved to public/icons/connection-recovery.svg; rendered blue via existing mask, pulse retained. Source C:/Users/misha/AppData/Local/Temp/codex-clipboard-ce553314-8819-4e51-9f6d-3aa74dc92b76.png.

Current heading revision: RoomReconnectCard takes explicit title prop. Static 20px user-traced icon shares centered row with title; no icon background/pulse. Title reuses ms-room-joining-word from room-joining-indicator.css, exactly the 1.8s shimmer used by RoomJoiningTip/Connecting to room; theme ink and reduced-motion fallback preserved. Production and isolated preview callers updated.

Whole-card shimmer revision: headings use ASCII three dots to avoid malformed ellipsis encoding. Corrected accidental encoding/line-ending churn in RoomPageLiveKit by rebuilding only the reconnect edit over HEAD. Whole-card subtle white/blue sheen shares the existing 1.8s loading shimmer; pointer-events none, clipped to card, reduced-motion disabled. Icon remains static.

Publication handoff 2026-12-04: isolated checkout C:/projects/mysession-reconnect-publish, branch codex/reconnect-dialog-polish based on origin/main 52187176. Only five reconnect-related files included; unrelated mobile/PiP changes remain in the original checkout. Vite production build passed in original checkout and the publication checkout. Local preview fixtures remain only in original checkout.

Animation timing refinement: 4.8s shared cycle, title sweeps during 0–35%, pauses, card sweeps during 45–85%, then rests. Sweeps do not move simultaneously. Scoped keyframes leave the normal joining indicator unchanged. Reduced-motion remains disabled for both effects. Same CSS mirrored to local preview checkout.
