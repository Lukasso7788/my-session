# MySession paywall and trial extension

Full architecture and operational context: [my-session-project-context.md](./my-session-project-context.md).

The shared PaywallModal is used by Header, SessionCard and RoomPageLiveKit. Subscribe opens Pricing. Apply to host opens Pricing with hosting=1 and the existing hosting application flow. Room fallback uses the same options and no longer mentions 15 sessions.

Supabase migration 20261211230502_self_serve_trial_extension.sql adds an authenticated, self-scoped RPC. The base trial is 504 hours from auth.users.created_at. After it expires, the first successful claim grants 168 hours from the server claim time. The existing primary key prevents repeat claims. Legacy extension rows retain their original expiration. Approved hosts, pending applicants with active access, premium entitlements and accounts with a forced paywall cannot claim. The extension does not modify Stripe or the entitlement row.

The hosting_access_state RPC supplies the new trialExtended field. Existing join authorization uses trialEndsAt. FreeSessionsNotice displays the remaining days beneath Header only during the extension. PaywallModal reloads the current page after a successful claim to refresh all access consumers.

Local demo routes are /paywall-preview.html and /paywall-preview.html?extended. They use sample state and do not exercise production billing or write to production. The migration has not been applied to production.
Host for free uses the same host-a-time.svg asset as the session actions.
Local PostgreSQL (PGlite) validation covered a successful seven-day claim, retry idempotence and rejection before base trial expiry.
The Host for free option uses the MySession blue accent and the Apply to host a session button label.
Hosting card uses a pale blue surface, brand-blue icon, and white CTA text on the room-control accent (#5286F6, hover #4678E4).
