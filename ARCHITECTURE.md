# Wordkind architecture and implementation notes

## Repository inspection (2026-12-16)
Existing app was a Vite + React + TypeScript client-only CampusTask tutoring marketplace. Its request/bid workflow, academic-assistance landing page, and seeded example requests did not fit the handwriting-services brief. Existing Firebase rules/functions/payment scaffolding were for the previous schema and could not be reused unchanged. Reworked the product into writer-first discovery and renamed the experience Wordkind. No uploaded Wordkind reference image was present in the workspace, so the supplied written design specification is implemented as source.

## Stack
React 18, TypeScript, Vite, lucide-react; Firebase JS SDK v11 (Google Authentication, Firestore, Storage, Cloud Functions). Local demo fallback persists in browser `localStorage`. Firebase configuration is optional at build/runtime via public `VITE_FIREBASE_*` variables in `.env.local`.

## Data model
- `writers/{uid}`: public portfolio/profile only: display name, college/department, bio, service categories, subjects, actual portfolio image URLs/paths, price model, turnaround, availability, optional location. Never put private auth data here.
- `bookings/{id}`: customerUid, writerUid, participants, service, requirements, deadline, status, listing/negotiated/agreed price, active proposal. Reads by participants; create by the customer; state/price mutations only callable functions.
- `bookings/{id}/messages/{id}`: participant-readable text; price proposal/system messages created by trusted functions. Chat attachment transfer is not implemented yet.
- `writers/{uid}/samples/{file}`: portfolio images, public by deliberate product design; writer-owned write/delete and size/type limited.
- `bookings/{id}/{file}`: private storage path scoped to booking participants; booking chat has attachment upload and download handling.
- `reviews`: rule scaffolding; callable validates completed booking, enforces uniqueness and updates writer rating aggregates; review form and profile review list are wired.
- `reports`, `transactions`: rule scaffolding only; no moderation dashboard or live payment ledger is wired.

## Trust boundaries
Firestore/Storage default-deny. Writer profile edit whitelist excludes rating/review counters. Booking client updates denied; `bookingAction` callable validates membership and active offer ownership, accepts only counterparty's current proposal and records price/status server-side. `createReview` enforces completed orders and one-review-per-order. Payment secrets must only be Firebase Functions secrets; no client-side final payment/commission. Public portfolios contain public images by intent, not private files.

## Development status / rollout
1. Product flow redesign and editorial paper palette complete.
2. Google popup authentication + profile doc listener wired; needs a configured Firebase project.
3. Writer profile, local demo profile, category/pricing editor and genuine photo upload wired. Local demo photos are Data URLs in that browser; Firebase images use Storage.
4. Discovery/filter/sort/profile gallery wired to writer documents.
5. Booking, private participant message persistence, callable negotiation/state scaffolding added.
6. Basic dashboards, booking attachments and review form/aggregation are wired. Protected admin moderation/report UI and live payments remain launch gaps.
7. Frontend and Functions compile; listing-price calculation has unit tests. No full workflow/browser/Firebase Emulator/security-rules tests exist yet.

## Required launch setup
Copy `.env.example` to `.env.local` and fill Firebase web-app config. In Firebase Console enable Google provider; create Firestore and Storage; add authorized deployment domains and App Check. `npm install` then `npm run dev`. In `functions/`, install dependencies, compile and deploy Functions. Deploy `firestore.rules`, `storage.rules`, and Functions via Firebase CLI. Test Rules and callables using Emulator Suite and two real test accounts. Create a custom-claim admin through a trusted Admin SDK script only (never a client profile flag). Enable provider payments only after Razorpay/marketplace approvals and implementing payment capture, refunds, payout reconciliation, idempotency and dispute paths.

## Security/privacy considerations before launch
Audit public writer profile content and image consent; implement image moderation/report workflows; remove local demo mode from production builds or prominently gate it. Add rate limits/App Check, message retention, account deletion, reporting/disputes, review aggregate jobs, private attachments, cancellation/refunds, payout/KYC and legal/privacy policies. Have qualified India counsel/accounting/payment provider review the marketplace and academic integrity restrictions.
