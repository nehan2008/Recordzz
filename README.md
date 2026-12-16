# Wordkind

Writer-first marketplace: browse student writers, inspect real handwriting portfolios, discuss a booking privately, and agree on price and scope before confirmation. No generated handwriting or seeded fake writer portfolios are used.

## Run locally

```bash
npm install
npm run dev
```

Without Firebase configuration, choose **Sign in → Try a customer / writer** to use local demo mode. Profile images, writer profiles, saved writers and booking/messages persist in this browser only. Demo mode is not account authentication, does not sync with another user/device, and does not charge/transfer money. To try the discovery journey, first enter writer mode, create a writer profile, upload your own actual handwriting images in **My studio**, save, then switch to customer demo and browse. Since the user asked for real handwriting photos, the marketplace is intentionally empty rather than seeded with synthetic samples.

## Firebase integration

1. Copy `.env.example` to `.env.local`, fill the Firebase web app config and restart Vite.
2. Enable Google sign-in in Firebase Authentication; create Firestore and Storage; configure authorized domains and App Check.
3. Deploy Firestore/Storage rules and Cloud Functions. Configure a Firebase Functions runtime compatible with `functions/package.json`.
4. For real multi-user tests, use two accounts: one writer uploads a real sample and publishes a profile; customer account initiates booking; negotiate; accept a proposal from the other account; test work status transitions.

Firebase web config in Vite is public, not a secret; restrict API key domains. Do not expose Admin SDK credentials or payment credentials in frontend variables.

## Known incomplete launch requirements

- Google auth/profile, Firestore writer profiles/messages/bookings, Storage portfolio upload and server-callable negotiations are wired but have not been exercised against an actual Firebase project.
- Booking attachments upload to booking-scoped Storage when Firebase is configured; demo attachments remain local to the browser. Validate deployed Storage rules and download-link privacy in the Firebase Emulator before launch.
- A completed-booking review form, callable validation and aggregate rating counter are wired; test duplicate reviews and the aggregate against a real/emulated Firebase project.
- Admin moderation/report/dispute dashboard is not implemented. Use custom claims set by a trusted Admin SDK process; never let a client grant admin access.
- Payment is not active; no Razorpay checkout, refunds, payouts, transaction ledger or reconciliation. Do not accept live funds yet. Intended commission: 10% on completed orders, explicitly not GST; provider support/approval must be confirmed.
- Account deletion, report workflow, cancellation/refund process, privacy policy, image moderation and production monitoring must be added before launch.
- No automated/browser/Firebase Emulator workflow tests exist yet. Build compiles; production deployment readiness is not claimed.

## Academic integrity
Users must follow institution policies and must not use the service to misrepresent authorship, complete prohibited assessments or fabricate lab results. Add staffed moderation and appeals/reporting before public launch.
