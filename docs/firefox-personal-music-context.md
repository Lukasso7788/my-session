# Firefox personal music playback — continuation context

Full project architecture: [my-session-project-context.md](./my-session-project-context.md). Root AGENTS.md requires Inter typography and a technical-context file for each code change.

Repository: C:/projects/mysession-reconnect-publish, GitHub Lukasso7788/my-session, branch codex/reconnect-dialog-polish based on current production main. User authorized fix, commit and push.

Music architecture: src/pages/RoomPageLiveKit.tsx owns separate room and personal RoomSoundscapeEngine instances. RoomSoundscapePanel calls selectPersonalSoundtrack synchronously from the For me track/play controls. Personal audio is local HTMLAudioElement playback; room soundtrack synchronization and tab-audio publishing are separate. Both soundtrack engines share src/lib/roomSoundscapes.ts, which manages two audio elements and crossfade loops.

Issue found: RoomSoundscapeEngine.play awaited loadedmetadata before calling HTMLAudioElement.play. A cold/slow request can lose transient user activation before play(), causing Firefox's autoplay policy to reject the request. MDN: https://developer.mozilla.org/en-US/docs/Web/Media/Guides/Autoplay and https://developer.mozilla.org/en-US/docs/Web/API/HTMLMediaElement/play . This is a code-level cause identified from inspection; the reporter's actual Firefox configuration was not reproduced.

Fix: set current volume/mute and invoke audio.play synchronously before the first await, alongside metadata readiness using Promise.all. Both promises have immediate rejection handlers. Then restore requested seek position, mark playing and schedule the existing loop. Existing cancellation, teardown, request-generation checks and standby fallback retained. No browser sniffing or weakened autoplay settings.

Regression tests: node --experimental-strip-types --test scripts/room-soundscape-playback.test.mjs (Node 22). Four tests passed: audible initial play occurs inside user activation before metadata; pause cancels pending load; rapid track switch only cancels old request; rejected autoplay releases metadata wait and surfaces error.

Local manual fixture (not published): firefox-music-local-test.mjs at 127.0.0.1:19247, serves actual engine and real rain MP3 with a six-second delay. Firefox installed, launched through Computer Use. Native browser test was blocked by tool policy: URL policy enforcement is not supported for this Windows browser. No clicks, browser settings or autoplay preferences changed. Do not claim actual Firefox playback was tested.

Pending verification at writing: full production build. Unrelated generated sitemap churn and .reconnect-build output remain uncommitted. User requested push/commit; stage only engine, regression test and this context.

Validation completed: npm run build passed, including Vite and all SEO/public route/schema/sitemap/browser-article checks. Four playback regression tests passed. Known pre-existing warnings: bundle size and outdated browsers data. Native Firefox validation remains unavailable due to Computer Use policy.
