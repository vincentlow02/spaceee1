# SPACEEE cloud history

## Architecture

`lib/supabase/browser.js` owns the cookie-backed browser singleton. Initialization restores an existing guest session and serializes anonymous sign-in across React effects and supported browser tabs. Guests can upgrade their current identity by setting an email and Spaceee password in the account dialog, preserving cloud-space ownership. Existing users can sign in with email and password; this switches accounts and does not merge the current guest workspace. Google OAuth is not used. The server client is request scoped; route handlers use `auth.getUser()` and write refreshed cookies to the outgoing response. No personalized Server Component currently reads sessions, so a global proxy is unnecessary.

The existing `spaceHistory.js` IndexedDB database is retained unchanged. `historyRepository.js` coordinates the cloud with that cache. A stable UUID identifies each space and generation across upload retries. The cloud is authoritative for saved records; pending local versions and legacy device records remain visible. Unassociated legacy records are never silently uploaded or attributed to a new identity. Clearing browser site data loses an unlinked anonymous identity.

## Email and password setup

Enable anonymous users and the Email provider in **Supabase Dashboard → Authentication → Providers**. Email confirmation can be enabled; if it is, a guest who adds an email and password must confirm the email before the account upgrade is complete. The dialog's guest option simply closes the prompt and keeps the anonymous session active. The application never asks for or handles a user's Google account password.

Image uploads go directly to the private Storage bucket to avoid hosted function request-size limits. The server validates metadata, establishes ownership, validates the uploaded image signature, and finalizes the generation. Retries reuse immutable object paths and IDs. Failed finalization leaves the same path available for retry, rather than risking deletion of an already committed image after a network timeout. Deleting a space first unpublishes it, removes its complete Storage folder (including incomplete uploads), then deletes metadata; a failed deletion remains retryable.

The sidebar shows five recent spaces. My Spaces uses pages of 20 cloud records and keeps legacy device history visible. Search queries the server; it is not restricted to the sidebar's five entries.

## Database setup

The development environment's CLI account does not list the configured project. Do not link this repository to a different accessible project merely to run SQL.

1. Open the Supabase Dashboard for the project matching `NEXT_PUBLIC_SUPABASE_URL`.
2. Open **SQL Editor → New query**.
3. Paste the complete contents of `supabase/migrations/202610200001_space_history.sql`.
4. Run it once. The migration is transactional. If tables with these names already exist, stop and compare their definitions before adapting the migration; do not drop existing history.
5. Verify tables `spaces`, `space_generations`, `shared_spaces`, and `space_generation_budget`; RLS must be enabled on all four.
6. Verify the `space-images` bucket is **private**, with a 20 MiB limit and only PNG/JPEG/WebP allowed.
7. Verify `storage.allow_only_operation(text)` is available. The published-image policy intentionally permits authenticated downloads only, not creation of shareable signed URLs. If the function is unavailable, upgrade Storage or adapt with a supported operation check; do not replace this policy with unrestricted public SELECT.
8. Correct the local publishable key if validation reports invalid format, then restart the Next.js server. Never put service-role credentials into a `NEXT_PUBLIC_` variable.

The migration does not modify Material Registry, Qwen configuration, or authentication providers.

P5 supplies a separate, review-only migration at `supabase/migrations/202610260001_generation_jobs.sql`. It has not been applied. Do not enable `SPACEEE_PERSISTENT_GENERATION_JOBS` until that migration and its owner RLS have been reviewed and manually applied to the correct project; see [Persistent Generation Jobs](./PERSISTENT_GENERATION_JOBS.md). The existing space/history migration remains unchanged.

## Privacy

`spaces` and `space_generations` are owner-only, including for anonymous signed-in users (the `authenticated` database role). The public gallery reads `shared_spaces`, an explicit snapshot containing only public title, description, ordered materials, and the pinned generation ID. Later refinements are not automatically shared. Unpublishing deletes this snapshot atomically.

The application never issues public signed image URLs. `/api/spaces/image?shared=<id>` checks the current publication, downloads through Storage RLS, and responds with `Cache-Control: private, no-store`. Direct public-bucket URLs are unavailable. A visitor who downloaded an image while it was public can retain that downloaded copy; unpublishing prevents subsequent authorized downloads.

## Generation cost controls

The `202610280001_remove_generation_quota_limits.sql` migration removes the daily per-identity and project-wide generation caps for both synchronous and queued generation. Auth checks and atomic generation-job identity checks remain enabled. The existing budget table continues recording daily attempt counts but no longer denies requests based on those counts. Removing these caps allows generation use and associated provider costs to grow without a daily ceiling; consider separate bot controls and provider spending alerts.

## Verification

Run `npm test`, `npm run lint`, and `npm run build`. The current repository has no separate typecheck script; the Next build runs its configured type validation.

Before release, run real tests with two independent browser profiles after SQL setup:

- A creates a result; refresh retains identity and history; refinement adds a second version to the same space.
- B cannot fetch A's `/api/spaces?id=...`, private version image or Storage object, rename it, or delete it.
- A shares version 1; B sees only version 1, not a private version 2.
- A unpublishes; B's next image request fails, including direct authenticated Storage download; B cannot create a signed URL.
- Retry a cloud save after disconnecting during upload/finalization: there must be one space/version per UUID.
- Legacy IndexedDB data stays visible without automatic cloud migration.
- Rename/delete, pagination/search, exhausted generation quota, and invalid MIME uploads are verified.

Real Supabase/RLS and Qwen verification must not be reported as passed while credentials or migrations are unavailable.
