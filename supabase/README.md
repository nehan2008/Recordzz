# Supabase Backend & Reproducible Migrations

- **Production project ref:** `fjgxbmdldrhiktqrmsuh`
- **Production URL:** `https://fjgxbmdldrhiktqrmsuh.supabase.co`
- **Region:** `eu-west-2`
- **Database engine:** PostgreSQL 17 (`major_version = 17` in `supabase/config.toml`)

## Client Configuration

Configure only browser-safe public variables in `.env.local` (never commit `.env.local`, database passwords, OAuth client secrets, or `service_role` / `sb_secret_*` keys):

```env
VITE_SUPABASE_URL=https://fjgxbmdldrhiktqrmsuh.supabase.co
VITE_SUPABASE_ANON_KEY=<your-browser-safe-supabase-publishable-key>
```

---

## Repository Migration History & Baseline Provenance

| File | Version | Purpose |
| --- | --- | --- |
| `supabase/migrations/20261216134910_consolidated_baseline.sql` | `20261216134910` | **Consolidated baseline** of all schema objects, security policies, least-privilege grants, `private.*` `SECURITY DEFINER` RPCs, `public.*` `SECURITY INVOKER` wrappers, triggers, Storage buckets/policies, Realtime publication, and physical-transcription service categories prior to `20261216151233`. |
| `supabase/migrations/20261216151233_fix_booking_counterpart_profile_read_policy.sql` | `20261216151233` | Original repository-tracked migration refining the `Participants read counterpart basic profile` RLS policy on `public.profiles`. |
| `supabase/seed.sql` | — | Idempotent reference seed for the 9 physical-transcription `public.service_categories` (never seeds synthetic writers, portfolio images, or reviews). |
| `supabase/config.toml` | — | Supabase CLI v3 (and v2) configuration (`major_version = 17`, Storage bucket definitions, local Auth URLs, `pg-delta` diff engine). |

### Why a Consolidated Baseline at `20261216134910` Was Chosen

Production project `fjgxbmdldrhiktqrmsuh` originally recorded six entries in `supabase_migrations.schema_migrations`:

1. `20261216131544` — `phase_1_profiles_and_writer_profiles`
2. `20261216134311` — `phase_2_marketplace_tables_and_storage`
3. `20261216134615` — `phase_3_least_privilege_and_booking_workflow`
4. `20261216134848` — `phase_3_1_secure_booking_creation_and_profile_reads`
5. `20261216134910` — `phase_3_2_indexes_and_policy_cleanup`
6. `20261216151233` — `fix_booking_counterpart_profile_read_policy`

Only migration #6 (`20261216151233`) existed in Git. Direct inspection of `fjgxbmdldrhiktqrmsuh` confirmed that between `20261216134615` and `20261216134848`, an out-of-band SQL refactoring was executed outside `schema_migrations` to create the `private` schema, move the six Phase 3 `SECURITY DEFINER` functions into `private.*`, and replace their `public.*` counterparts with `SECURITY INVOKER` wrappers. Consequently:

- Replaying the raw historical statements from `schema_migrations` fails on a clean database (`schema "private" does not exist` at `20261216134848`) and omits the `private.*` wrapper split for the other six functions.
- Fabricating edited SQL inside five separate historical files (`20261216131544`–`20261216134910`) would misrepresent reconstructed DDL as original historical migrations.
- Anchoring a single **consolidated baseline** at `20261216134910` (matching `supabase migration squash --version 20261216134910`) while keeping the genuine checked-in `20261216151233` file untouched:
  1. Makes any fresh local or hosted Supabase database 100% reproducible with zero schema drift against production.
  2. Preserves Git commit history for `20261216151233`.
  3. Avoids creating any "unapplied" migration timestamp on production (`20261216134910` and `20261216151233` are already recorded as applied in production's `schema_migrations`, eliminating accidental re-execution risk before history alignment).

---

## Initializing a Fresh Supabase Project or Local Stack

### Local Development (Supabase CLI v3)

```bash
# Validate configuration
supabase config validate

# Start local Supabase stack (Docker/Podman or `--runtime native` where supported)
supabase start

# Reset local database cleanly from migrations + seed.sql
supabase db reset
```

### Fresh Hosted Supabase Project

```bash
# Link the new empty Supabase project
supabase link <new-project-ref>

# Push consolidated baseline + subsequent migrations + reference category seed
supabase db push --include-seed --remote
```

---

## Safe Production Migration-History Alignment Procedure (`fjgxbmdldrhiktqrmsuh`)

> **IMPORTANT:** Do **not** run `supabase db reset --remote` against production. `migration repair` mutates **only** the `supabase_migrations.schema_migrations` tracking table — it never executes, alters, or drops any tables, rows, policies, buckets, or Auth users.

### Prerequisites
- Supabase CLI **v3.x** (`supabase --version` >= `3.0.0`, which uses `--remote` instead of deprecated `--linked` and prompts for confirmation on all hosted mutations, defaulting to `No`).
- Coordinate with teammates so no other migration is pushed during alignment.

### Step 1 — Link & Inspect Current Drift (Read-Only)

```bash
supabase link fjgxbmdldrhiktqrmsuh
supabase migration list --remote
```

Expected output before alignment (`20261216134910` and `20261216151233` already match; the four superseded pre-baseline entries appear only on `Remote`):

```text
 Local          | Remote         | Time (UTC)
----------------|----------------|---------------------
                | 20261216131544 | 2026-12-16 13:15:44
                | 20261216134311 | 2026-12-16 13:43:11
                | 20261216134615 | 2026-12-16 13:46:15
                | 20261216134848 | 2026-12-16 13:48:48
 20261216134910 | 20261216134910 | 2026-12-16 13:49:10
 20261216151233 | 20261216151233 | 2026-12-16 15:12:33
```

### Step 2 — Mark Only the Four Superseded Pre-Baseline Versions as `reverted`

```bash
supabase migration repair \
  20261216131544 \
  20261216134311 \
  20261216134615 \
  20261216134848 \
  --status reverted \
  --remote
```

Review the `Target:` prompt confirming project `fjgxbmdldrhiktqrmsuh`, then confirm `Yes`. (This deletes only those four metadata rows from `supabase_migrations.schema_migrations`; `20261216134910` and `20261216151233` remain applied.)

### Step 3 — Verify History & Schema Sync (Read-Only / Dry-Run)

```bash
# Confirm 1:1 Local <-> Remote version alignment
supabase migration list --remote

# Confirm zero pending migrations would run
supabase db push --dry-run --remote

# Optional: confirm zero schema drift via pg-delta
supabase db diff --remote
```

Expected result:
- `supabase migration list --remote` shows only `20261216134910` and `20261216151233` on both `Local` and `Remote`.
- `supabase db push --dry-run --remote` reports `Remote database is up to date.`

### Step 4 — Ongoing Team Workflow Going Forward

1. Create new migrations locally: `supabase migration new <descriptive_name>`
2. Test with a clean local reset: `supabase db reset`
3. Commit the SQL file under `supabase/migrations/` and open a PR.
4. Apply to production exclusively via `supabase db push --remote` (never edit production schema directly in the Dashboard SQL Editor).

---

## Schema & Security Architecture Summary

- **15 `public` tables (RLS enabled on all 15):** `profiles`, `writer_profiles`, `service_categories`, `writer_services`, `portfolio_samples`, `favorites`, `bookings`, `booking_offers`, `booking_messages`, `booking_attachments`, `booking_events`, `reviews`, `notifications`, `reports`, `admin_audit_log`.
- **Least-privilege grants:**
  - `profiles`: `authenticated` has `SELECT (id, full_name, avatar_url)` and `UPDATE (full_name, avatar_url)` only (`email` and `role` are inaccessible to client roles, preventing email scraping and self-promotion to `admin`).
  - `writer_profiles`: public `SELECT` when `is_published = true`; `authenticated` `INSERT`/`UPDATE` restricted to whitelisted profile fields (`rating_average`, `review_count`, and `completed_count` are server-managed).
  - `bookings`, `booking_offers`, `reviews`, `booking_events`: client `INSERT`/`UPDATE`/`DELETE` revoked; all mutations flow through `private.*` `SECURITY DEFINER` functions exposed via `public.*` `SECURITY INVOKER` RPC wrappers:
    - `create_booking_inquiry`
    - `create_booking_offer`
    - `accept_booking_offer`
    - `accept_booking_scope`
    - `update_booking_requirements`
    - `transition_booking_status`
    - `create_booking_review`
  - `admin_audit_log`: `service_role` only.
- **Two-part booking confirmation:** A booking transitions from `negotiating` to `confirmed` only when `agreed_price_paise` is accepted **and** both customer and writer accept the current `requirements_version`. Updating requirements increments `requirements_version`, clears both scope approvals and `agreed_price_paise`, supersedes pending offers, and preserves `listed_price_snapshot_paise`.
- **Storage buckets:**
  - `portfolio-samples`: public read (`10 MiB`, `image/jpeg`, `image/png`, `image/webp`), writer-owned writes/deletes at `{userId}/{filename}`.
  - `booking-files`: private participant-only bucket (`15 MiB`), scoped to `{bookingId}/{userId}/{filename}`, served via short-lived signed URLs.
- **Realtime:** `supabase_realtime` publishes `public.bookings`, `public.booking_messages`, and `public.booking_offers`.
- **Product rules:** Physical transcription of customer-supplied material only (`Assignments` excluded); one Google-authenticated account acts as both customer and writer; 10% platform commission (not GST); payments disabled in this release.
