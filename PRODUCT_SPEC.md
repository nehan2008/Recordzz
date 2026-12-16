# Wordkind — Student Handwriting Transcription Marketplace

## Product Definition

A discovery-first marketplace where customers browse independent student writers, inspect real writer-uploaded handwriting photographs, compare physical transcription services/pricing, and initiate a private booking inquiry. No request-and-bid board and no assessed-work completion.

## Physical Transcription & Academic Integrity

- Customers supply the complete source material; writers physically transcribe it.
- Completing assignments or assessed coursework, fabricating practical/lab results, misrepresenting authorship, and uploading AI-generated or synthetic handwriting samples are strictly prohibited.
- The misleading `Assignments` category has been removed; supported categories cover physical transcription of customer-supplied records, notes, fair copies, diagrams, and documentation.

## Booking & Negotiation Rules

1. Every inquiry is created via `create_booking_inquiry` and starts as `Negotiating` with `listed_price_snapshot_paise` preserved separately from negotiated pricing.
2. Participants discuss details privately, share source attachments (`booking-files` private bucket via short-lived signed URLs), propose whole-rupee prices (`create_booking_offer`), and refine requirements (`update_booking_requirements`).
3. **Two-part confirmation rule:** A booking becomes `Confirmed` **only** when:
   - The counterparty accepts an active price offer (`accept_booking_offer`), **and**
   - Both customer and writer explicitly accept the same current `requirements_version` (`accept_booking_scope`).
4. Updating requirements increments `requirements_version`, clears both scope approvals, invalidates any previously agreed price, and supersedes pending offers.
5. Subsequent workflow states (`In progress`, `Submitted`, `Revision requested`, `Completed`, `Cancelled`) are enforced server-side via `transition_booking_status`.

## Profiles, Privacy & Commission

- One Google-authenticated Supabase account can act as both customer and writer.
- Published writer profiles, active writer services, published handwriting samples, and completed-booking reviews are publicly readable (including to logged-out visitors).
- Booking conversations, offers, and private attachments are restricted to the booking's customer and writer via Supabase RLS and Storage policies.
- Platform commission is **10%** on completed bookings (not GST). Payments are **not enabled** in this release.
