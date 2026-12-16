# Recordzz (Wordkind)

Writer-first physical handwriting transcription marketplace: browse published student writers, inspect real writer-uploaded handwriting photographs, open a private booking inquiry, and agree on both price and transcription scope before confirmation.

## Product Scope & Restrictions

- **Physical transcription only:** Customers supply the complete source material; writers physically transcribe it.
- **Prohibited work:** No completing assignments or assessed coursework, no fabricated practical/lab results, no deceptive authorship, and no AI-generated handwriting or synthetic portfolio samples.
- **Unified accounts:** One Google-authenticated Supabase account can act as both customer and writer.
- **Commission & payments:** Platform commission is **10%** on completed bookings (not GST). Payments are **not enabled** in this release.

## Local Setup

1. Install dependencies:

```bash
npm install
```

2. Create `.env.local` from `.env.example` (never commit `.env.local` or secret/service-role keys):

```env
VITE_SUPABASE_URL=https://fjgxbmdldrhiktqrmsuh.supabase.co
VITE_SUPABASE_ANON_KEY=<your-browser-safe-supabase-publishable-key>
```

3. Start the Vite dev server:

```bash
npm run dev
```

4. Run tests and production build:

```bash
npm test
npm run build
```

> **Development-only sandbox:** Production builds and configured Supabase environments never use `localStorage` for profiles, writer listings, favorites, bookings, or messages. An in-memory-only UI sandbox is available strictly when running `npm run dev` without Supabase environment variables configured.

## Supabase Configuration

- **Project ref:** `fjgxbmdldrhiktqrmsuh` (`https://fjgxbmdldrhiktqrmsuh.supabase.co`)
- **Authentication:** Supabase Auth with Google OAuth (`supabase.auth.signInWithOAuth({ provider: 'google' })` using PKCE flow and `onAuthStateChange` session persistence).
  - In the Supabase Dashboard (**Authentication → Providers → Google**), enable Google OAuth with valid Google Cloud OAuth Client ID & Secret.
  - Under **Authentication → URL Configuration**, set your **Site URL** and add local/deployed origins (e.g. `http://localhost:5173` and your production domain) to **Redirect URLs**.
  - Until Google OAuth is enabled in the dashboard, the app surfaces an explicit configuration notice rather than faking authentication.
- **Storage buckets:**
  - `portfolio-samples` (public read; writer-owned upload/delete at `{userId}/{filename}`, JPEG/PNG/WebP up to 10 MB).
  - `booking-files` (private participant-only access at `{bookingId}/{userId}/{filename}`, up to 15 MB, downloaded exclusively via short-lived signed URLs).
- **Realtime:** Subscribes to `postgres_changes` on `public.bookings`, `public.booking_offers`, and `public.booking_messages`.

## Booking & Confirmation Rules

Bookings are never inserted or mutated directly from the client. All state changes go through server-side Supabase RPCs:

- `create_booking_inquiry(p_writer_id, p_service_id, p_subject, p_quantity, p_deadline, p_instructions, p_requirements_text)` — snapshots the original listed service price in paise (`listed_price_snapshot_paise`) and opens the booking as `negotiating`.
- `create_booking_offer(p_booking_id, p_amount_paise)` — supersedes prior pending offers and posts a new offer on the current `requirements_version`.
- `accept_booking_offer(p_offer_id)` — records `agreed_price_paise` (counterparty only) without overwriting `listed_price_snapshot_paise`.
- `accept_booking_scope(p_booking_id)` — records the acting participant's explicit acceptance of the current `requirements_version`.
- `update_booking_requirements(p_booking_id, p_requirements_text, p_instructions, p_deadline)` — increments `requirements_version`, clears both scope approvals, clears `agreed_price_paise`, and supersedes pending offers.
- `transition_booking_status(p_booking_id, p_next_status)` — enforces participant-authorized workflow transitions (`Negotiating` → `Confirmed` → `In progress` → `Submitted` → `Revision requested` / `Completed`, plus `Cancelled`).
- `create_booking_review(p_booking_id, p_rating, p_body)` — allows the customer of a completed booking to submit one review and updates writer rating aggregates.

A booking transitions from `Negotiating` to `Confirmed` **only** when **both** conditions hold simultaneously:
1. A price offer on the current `requirements_version` has been accepted (`agreed_price_paise` is set).
2. Both customer and writer have explicitly accepted the same current `requirements_version`.
