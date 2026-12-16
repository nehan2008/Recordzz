-- Tighten defense-in-depth booking policies and align RPC grants.
-- Direct INSERT remains revoked; these policies are not a replacement for RPC validation.

drop policy if exists "Participants propose offers" on public.booking_offers;
create policy "Participants propose offers"
on public.booking_offers
for insert
to authenticated
with check (
  proposed_by = (select auth.uid())
  and status = 'pending'
  and exists (
    select 1
    from public.bookings b
    where b.id = booking_offers.booking_id
      and (select auth.uid()) in (b.customer_id, b.writer_id)
      and b.status = 'negotiating'
      and b.requirements_version = booking_offers.requirements_version
  )
);

drop policy if exists "Customers review completed bookings" on public.reviews;
create policy "Customers review completed bookings"
on public.reviews
for insert
to authenticated
with check (
  reviewer_id = (select auth.uid())
  and exists (
    select 1
    from public.bookings b
    where b.id = reviews.booking_id
      and b.customer_id = (select auth.uid())
      and b.writer_id = reviews.writer_id
      and b.status = 'completed'
  )
);

-- The public wrapper was executable by service_role, but its private
-- implementation intentionally grants execution only to authenticated users.
-- Remove the unusable and unnecessary service_role grant for consistency.
revoke execute on function public.create_booking_inquiry(uuid, uuid, text, integer, date, text, text)
from service_role;
