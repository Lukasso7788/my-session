# StudyStream alternatives publication — continuation context

Full project architecture: [my-session-project-context.md](./my-session-project-context.md).

Working repository C:/projects/mysession-reconnect-publish; GitHub Lukasso7788/my-session, production branch main. Vercel my-session, project prj_DBd5YBg9YtKBhlhPoaQKXo1SX5cx, team team_4Dvl33owNJ0TlIqwLeNmmWFs. Publication is explicitly authorized by the owner.

MySession is a React/TypeScript/Vite application. Blog posts are bundled Markdown in src/content/blog with metadata in src/data/blog-editorial-manifest.json. src/data/blogEditorial.ts discovers Markdown via import.meta.glob; database posts override matching bundled slugs. scripts/prerender-blog.mjs generates crawler-readable HTML; scripts/generate-seo-assets.mjs generates sitemaps. Production deployment uses Git integration after push to main.

New article /blog/studystream-alternatives: approved English comparison of MySession, Focusmate and Flow Club, official external sources, first-party disclosure, dated fact check, internal related-article links and /sessions CTA. Study Together is explicitly described as part of StudyStream, not a separate alternative. No unverified MySession free limits or competitor price claims added. SEO title/canonical/social image/schema/route test driven by the existing manifest.

Cover public/blog/editorial/studystream-alternatives-cover.jpg is a 1200x630 JPEG composed from a real signed-out public session-directory screenshot. Source scripts/editorial-covers/photos/studystream-alternatives-ui.jpg captured through browser UI on 2026-12-04. Crop excludes public scheduled-host profiles and only shows MySession room cards. No generated imagery or implication that competitors' UI is pictured. Reproduce with python scripts/editorial-covers/render-screenshot-cover.py (Pillow, Windows Arial fonts). Composition reference in scripts/editorial-covers/compositions/studystream-alternatives.html. Source metadata kind=screenshot added to scripts/editorial-covers/sources.json.

Photo pipeline is still unchanged for stock photos: download/render scripts skip screenshot entries. Client and prerender omit stock-photo credit for screenshot; article provides direct MySession screenshot attribution. Editorial verifier accepts only first-party MySession screenshot provenance alongside existing Pexels checks and checks source screenshot exists. Existing dimensions/size/schema/canonical/route/sitemap/Markdown checks retained.

Validation: npm run build passed, including all eight SEO verification stages, 24 editorial routes/browser articles and 57 sitemap pages. Known existing bundle-size and outdated browsers-data warnings. Cover visually inspected before publication. Verify deployed URL and cover after Git push; do not claim live publication before checking.

Prior approved reconnect timing adjustment is separate: 4.8s alternating title/card shimmer in RoomReconnectCard.css; context docs/room-reconnect-design-context.md. Unrelated unfinished mobile/PiP changes remain in C:/projects/mysession-mac-web-release, not this checkout. Do not add .reconnect-build or local node_modules junction to Git.

Owner typography requirement (2026-12-04): all MySession text should use Inter; wordmark uses Inter Extra Bold 800. Cover regenerated with bundled Inter Bold, Regular and ExtraBold WOFF2, decoded in memory via fontTools + Brotli for Pillow. No system Arial dependency. Persisted in root AGENTS.md and local user memory. Reproduce requires Pillow, fonttools and brotli.
