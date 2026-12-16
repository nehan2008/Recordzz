# Supabase backend

Project ref: `fjgxbmdldrhiktqrmsuh`  
Project URL: `https://fjgxbmdldrhiktqrmsuh.supabase.co`  
Region: `eu-west-2` (keep this project for now; region migration can be planned later).

## Client configuration
Use `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`. The browser-safe publishable key is permitted in client code; never use a `service_role` or secret key in Vite or Git.

## Existing remote database state
The remote project already contains:
- Phase 1: `profiles`, `writer_profiles`, profile bootstrap trigger.
- Phase 2: marketplace tables, RLS policies, service categories, public `portfolio-samples` bucket and private `booking-files` bucket.
- Phase 3: least-privilege table grants, private SECURITY DEFINER workflow functions with public SECURITY INVOKER RPC wrappers, and Realtime publication for bookings/messages/offers.

The project was connected after Phase 1/2 were applied. The first five remote migrations (Phase 1, Phase 2, Phase 3, Phase 3.1 and Phase 3.2) are not yet checked in as SQL files. The later `20261216151233_fix_booking_counterpart_profile_read_policy.sql` migration is checked in. Before using `supabase db push` on a fresh project, reconstruct and baseline the missing migrations from the live schema; do not replay unknown migrations against this project.

## Tables
`profiles`, `writer_profiles`, `service_categories`, `writer_services`, `portfolio_samples`, `favorites`, `bookings`, `booking_offers`, `booking_messages`, `booking_attachments`, `booking_events`, `reviews`, `notifications`, `reports`, `admin_audit_log`.

## Required booking RPCs
- `create_booking_inquiry(p_writer_id, p_service_id, p_subject, p_quantity, p_deadline, p_instructions, p_requirements_text)`
- `create_booking_offer(p_booking_id, p_amount_paise)`
- `accept_booking_offer(p_offer_id)`
- `accept_booking_scope(p_booking_id)`
- `update_booking_requirements(p_booking_id, p_requirements_text, p_instructions, p_deadline)`
- `transition_booking_status(p_booking_id, p_next_status)`
- `create_booking_review(p_booking_id, p_rating, p_body)`

A booking is confirmed only after an offer has been accepted (which sets the agreed price) AND both customer and writer accept the current requirements version. Updating requirements increments the version, clears both scope approvals and agreed price, and supersedes pending offers. Listed price snapshots must never be overwritten by negotiation.

## Storage
- Public `portfolio-samples` bucket: writer-owned paths `{userId}/{filename}`.
- Private `booking-files` bucket: `{bookingId}/{userId}/{filename}`; download only with short-lived signed URLs.

## Product constraints
Physical transcription of material supplied by the customer only. No completing assessed work, fabricating lab results, or misrepresenting authorship. One account may act as both customer and writer. Platform commission is 10%, not GST. Payments are not enabled in this release.
