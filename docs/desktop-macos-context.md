# MySession Desktop for macOS

The macOS preview packages the hosted Electron app from this repository for Apple Silicon and Intel. Run `npm ci` and `npm run dist:mac` in `desktop` on a Mac. The `MySession macOS preview` workflow builds both DMGs on GitHub Actions and checks Mach-O architecture, bundle signing, the OAuth URL scheme and disk-image integrity. The workflow runs on `codex/macos-preview` or by manual dispatch when available.

The Electron shell uses the production MySession site with its persistent session partition and sandbox. `desktop/main.cjs` handles camera and microphone permissions, navigation and media; `browser-auth.cjs` and `oauth-protocol.cjs` handle system-browser OAuth and the `mysession://` return. macOS declares camera and microphone usage strings and packages the existing OAuth protocol into Info.plist. The Windows auto-update feed is only checked on Windows.

The DMGs are ad-hoc signed previews. Developer ID signing and Apple notarization require the owner's Apple Developer credentials. The separate Windows 0.5.0 Local Voice preview uses Windows-specific llama.cpp and Whisper binaries and is not bundled in this macOS build. Its source and model integration are documented at `C:/projects/mysession-local-voice/docs/desktop-local-voice-context.md`. The web project map is `C:/Users/misha/.codex/worktrees/music-personal-dark/my-session/docs/my-session-project-context.md`.

For a runtime check on a Mac, copy MySession.app to Applications, open it, sign in and join a test room. Verify camera, microphone, screen sharing and Google/Discord browser return. macOS permissions and actual media should be verified on physical hardware.
