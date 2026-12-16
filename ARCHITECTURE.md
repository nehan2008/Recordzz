# Wordkind (Recordzz) Architecture & Implementation Notes

## Stack

- **Frontend:** React 18, TypeScript, Vite 6, `lucide-react`
- **Backend:** Supabase (`@supabase/supabase-js` v2 — Auth, PostgreSQL with Row-Level Security & least-privilege column grants, SECURITY DEFINER RPC workflow functions, Realtime `postgres_changes`, and Supabase Storage)
- **Testing:** Vitest (`src/domain.test.ts`)

Firebase SDKs, Firestore/Storage rules, and Cloud Functions have been completely removed. `localStorage` is never used as a persistence layer for marketplace profiles, listings, favorites, bookings, offers, messages, or reviews.

## Frontend Modules

- `src/supabase.ts` — Typed Supabase client (`createClient<Database>`), PKCE session persistence, Google OAuth sign-in (`signInWithOAuth({ provider: 'google' })`), OAuth provider readiness check (`/auth/v1/settings`), redirect error handling, and sign-out.
- `src/database.types.ts` — TypeScript definitions for all 15 `public` tables (`profiles`, `writer_profiles`, `service_categories`, `writer_services`, `portfolio_samples`, `favorites`, `bookings`, `booking_offers`, `booking_messages`, `booking_attachments`, `booking_events`, `reviews`, `notifications`, `reports`, `admin_audit_log`) and all 7 booking/review RPC functions.
- `src/domain.ts` — Pure business rules: rupee↔paise conversions, listed total calculation, DB↔UI status and pricing-model mappers, two-condition booking confirmation evaluator, requirements-version reset semantics, participant transition guards, and storage path/file validators.
- `src/marketplaceApi.ts` — Normalized Supabase data access, RPC wrappers, portfolio image upload/removal, private booking file upload, and short-lived signed URL generation.
- `src/App.tsx` & `src/styles.css` — Wordkind editorial discovery experience, filters/sorts, writer studio, portfolio lightbox, private booking chat, scope/offer confirmation checklist, status transitions, and customer reviews.

## Normalized Database Mapping

- **`profiles`:** Bootstrapped automatically via trigger `on_auth_user_created_create_profile` on `auth.users`. Authenticated users have least-privilege `SELECT (id, full_name, avatar_url)` and `UPDATE (full_name, avatar_url)`. One account acts seamlessly as both customer and writer.
- **`service_categories`:** Publicly readable physical-transcription categories (`Assignments` is excluded).
- **`writer_profiles`:** Publicly readable when `is_published = true` (including to logged-out visitors); editable only by `user_id = auth.uid()` across whitelisted profile columns (`rating_average`, `review_count`, and `completed_count` are server-managed).
- **`writer_services`:** Each selected category in the writer studio is persisted as an individual normalized `writer_services` row with `listed_price_paise` and `pricing_model` (`per_page`, `per_experiment`, `per_record`, `custom_quote`).
- **`portfolio_samples` + `portfolio-samples` bucket:** Publicly readable photographs of genuine handwriting stored under `{userId}/{filename}` (JPEG/PNG/WebP, max 10 MB), writable/deletable only by the owning writer.
- **`favorites`:** Authenticated user shortlist (`customer_id`, `writer_id`, with `customer_id <> writer_id`).
- **`bookings`, `booking_offers`, `booking_events`:** Client `INSERT`/`UPDATE` are revoked. All mutations flow through `private.*` `SECURITY DEFINER` functions exposed via `public.*` RPC wrappers:
  - `create_booking_inquiry` computes `listed_price_snapshot_paise` server-side from the chosen `writer_services` row and keeps it separate from `agreed_price_paise`.
  - `create_booking_offer` and `accept_booking_offer` manage paise offers scoped to `requirements_version`. Accepting an offer sets `agreed_price_paise` and **never** confirms a booking unless both participants have also accepted the current `requirements_version`.
  - `accept_booking_scope` records only the caller's acceptance (`customer_accepted_scope_version` or `writer_accepted_scope_version`) for `requirements_version`, transitioning to `confirmed` only when `agreed_price_paise IS NOT NULL` and both scope versions equal `requirements_version`.
  - `update_booking_requirements` increments `requirements_version`, clears both scope approvals, resets `agreed_price_paise` to `NULL`, and marks pending offers `superseded`.
  - `transition_booking_status` enforces valid participant-specific transitions (`confirmed` → `in_progress` → `submitted` → `revision_requested` / `completed`, and `cancelled` while `negotiating` or `confirmed`) and increments `writer_profiles.completed_count` on completion.
- **`booking_messages` & `booking_attachments` + `booking-files` bucket:** Participant-only text messages (`message_type = 'text'`) and private attachments stored at `{bookingId}/{userId}/{filename}` (max 15 MB). Private attachments are never exposed via public URLs; downloads generate short-lived (60-second) signed URLs on demand.
- **`reviews`:** Publicly readable; created exclusively via `create_booking_review`, which verifies `status = 'completed'`, enforces one review per booking, and recalculates `writer_profiles.rating_average` and `review_count`.
- **Realtime:** `supabase_realtime` publishes `bookings`, `booking_offers`, and `booking_messages` so open conversations update live for both participants.

## Pre-Launch Operational Checklist

1. Enable **Google OAuth** in Supabase Dashboard (**Authentication → Providers → Google**) and configure **Site URL** + **Redirect URLs** under **Authentication → URL Configuration**.
2. Align production migration history on `fjgxbmdldrhiktqrmsuh` with the checked-in `20261216134910_consolidated_baseline.sql` using the metadata-only `supabase migration repair` steps documented in `supabase/README.md`.
3. Implement staffed moderation UI for `reports` / `admin_audit_log` before public launch.
4. Keep payments disabled until marketplace payment provider approval, escrow/refund handling, and payout reconciliation are implemented (platform commission is 10%, not GST).
