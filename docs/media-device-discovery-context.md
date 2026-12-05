# MySession: room media device discovery handoff

Updated 2026-12-05. This file is the current task handoff; use it together with
`docs/my-session-project-context.md` for the project-wide architecture map.
Older checkout and deployment notes in that map are historical.

## Project architecture

MySession is a Vite/React/TypeScript application. `src/pages/RoomPageLiveKit.tsx`
owns room lifecycle, pre-join preferences, browser media devices, LiveKit local
track publication and participant state. The LiveKit server carries room media;
Supabase supplies authentication and persisted application data. Vercel hosts
the web frontend. Desktop and Android shells consume the web room with their
platform integration layers; this change does not rebuild installers/APKs.

`src/pages/livekit/LiveKitBottomBarLegacy.tsx` is the active room controls
implementation. Device menus receive enumerated lists, selected IDs, switching
callbacks and discovery state from RoomPage. `room-media-menu.css` contains
responsive menu positioning. PreJoinModal owns the setup UI while the parent
owns preferences and capture. Do not move LiveKit publication into menu code.
Use Inter throughout and Inter Extra Bold (800) for the MySession wordmark.

## Checkout and scope

Working checkout: `C:/projects/mysession-reconnect-publish`.
Branch: `codex/reconnect-dialog-polish`; base origin/main `e99768ea`.
The ambient music-personal-dark checkout is not the active checkout.
Prior commits added focus-unmute confirmation, mobile camera menu containment,
and dialog enter/exit animation; preserve all of them.

User reports empty room device lists despite browser detection, and requests
the microphone menu receive the mobile adaptation already applied to camera.
No database migration, auth changes or backend secrets are involved.

## Implementation

- `src/lib/browserMediaDevices.ts` groups by kind, deduplicates exact kind/ID
  pairs, preserves browser order/default aliases, and retains saved selection
  when enumeration is empty/privacy masked. A genuinely absent selected ID
  falls back to an available device.
- RoomPage uses a stable `useLatestCallback` for enumeration. Previously its
  identity depended on selected IDs and could retrigger pre-join bootstrap.
  It reads current selection after await, ignores stale enumeration results
  through a generation counter, and skips hidden-page results.
- Re-enumeration runs on devicechange, permission change where supported,
  focus/visible-page return, connection, and microphone/camera capture changes.
  Event refresh is debounced 200ms, with listener/timer cleanup on unmount.
  The capture-state effect must remain below connected/micOn/camOn declarations.
- Enumeration never prompts automatically. If labels/IDs are unavailable the
  menu exposes an explicit Allow microphone/camera access action. It acquires
  only that media kind, re-enumerates with the temporary track alive, and stops
  all temporary tracks in finally. It never publishes them to the room.
- Both menus expose Refresh devices, loading and error feedback. Denied access
  explains the browser permission requirement. These actions do not bypass
  browser/OS restrictions or enable the participant's room microphone.
- On mobile both menus use a fixed inset, safe-area bottom offset, viewport
  bounded height and internal scrolling. Existing desktop positioning and
  direct device selection remain intact.

## Verification and practical limits

`node --experimental-strip-types --test scripts/browser-media-devices.test.mjs`
passes three tests: kind-specific default aliases/dedup/order, masked-list
selection preservation, and valid selection/disconnection fallback.
Vite production build passes. Standard TypeScript invocation is blocked by
existing tsconfig.node.json reference configuration (TS6306/TS6310). A temporary
config without references exposes existing source errors elsewhere; the new
visibility narrowing error found during verification was corrected with
document.hidden. Do not claim the entire repository typechecks cleanly.

Local fixture `focus-controls-local-preview.html` / `.tsx` uses the real bottom
bar with simulated devices. It is untracked and must not ship. HTTP responds
200 at port 19248; the in-app browser currently reports connection refused, so
interactive visual verification and actual hardware switching are unverified.
The fixture does not acquire actual microphone/camera access. Hardware follow-up:
open a room muted, change browser permissions, return to the tab, plug/unplug a
USB mic, select another input, and confirm the local LiveKit track switches.
Repeat with camera off/on and OBS camera. Check mobile menu scroll and bounds.

Keep temporary build directories, fixtures, screenshots, typecheck config and
generated sitemap churn out of this focused commit. No manual production
promotion is part of this change; main push follows the existing release flow.
