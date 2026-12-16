-- Keep counterpart profile visibility limited to users who share a booking.
-- Each participant can read only the counterpart's basic profile columns (the
-- column-level SELECT grant separately limits these to id/full_name/avatar_url).
drop policy if exists "Participants read counterpart basic profile" on public.profiles;

create policy "Participants read counterpart basic profile"
on public.profiles
for select
to authenticated
using (
  id = (select auth.uid())
  or exists (
    select 1
    from public.bookings b
    where
      (b.customer_id = (select auth.uid()) and b.writer_id = profiles.id)
      or
      (b.writer_id = (select auth.uid()) and b.customer_id = profiles.id)
  )
);
