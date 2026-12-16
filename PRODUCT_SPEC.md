# Wordkind — Student handwriting marketplace

## Product definition
A discovery-first marketplace where customers browse independent student writers, inspect real writer-uploaded handwriting photographs, compare services/pricing and initiate a private booking conversation. No request-and-bid workflow.

## Booking rules
A booking inquiry stores service, subject, quantity, deadline and instructions. It starts `Negotiating`, never as a confirmed paid order. Writer/customer can discuss scope and propose/counter a whole-rupee price. Only acceptance of the other participant's active price proposal confirms the booking and stores the agreed final price. Subsequent states: `Confirmed`, `In progress`, `Submitted`, `Revision requested`, `Completed`, `Cancelled`.

## Profiles and privacy
One Google-authenticated account can be a customer and writer. Writer profile includes college/department, bio, categories, subjects, real portfolio images, price model, turnaround, availability and optional location. Do not fabricate handwriting images, testimonials, ratings or listing metrics. Portfolio images are intentionally public; booking attachments/chat remain private to participants.

## Commission and payments
Platform commission: 10% of completed booking value, not GST. Payment integration is planned but not active until credentials/provider marketplace approval, refunds and payouts are implemented. No escrow claim. Frontend is never authoritative for payment, price acceptance or commission.

## Academic integrity
The product sells handwritten copying/record services. The service must not be used to misrepresent authorship, complete assessments unlawfully, fabricate lab results, or breach institution rules. Provide transparent policies, reporting and moderation before launch.

## Current feature status
- Implemented: Wordkind editorial discovery homepage, filters/sorts, writer profile editor, actual local image uploads in demo, public profile portfolio viewer/lightbox, writer dashboard, booking inquiry, local chat/messages, price proposals/acceptance, status flow, saved profiles, responsive UI.
- Firebase integration code: Google popup auth/session, public writer profile Firestore, profile sample Firebase Storage uploads, private booking/message persistence and callable price/status operations; activate by supplying Firebase project environment values and deploying Functions/rules.
- Incomplete/prelaunch: booking attachments are selected but not uploaded, reviews UI/aggregation, protected admin dashboard/report moderation UI, full refund/cancellation/payment provider/payout integration, end-to-end/security tests, real multi-account test with provisioned Firebase. No fake writer profiles or fake writing samples are seeded.
- Demo mode uses local browser storage, is not synchronized across browsers/users and has no real payment/authentication.
