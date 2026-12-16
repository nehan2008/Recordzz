-- =============================================================================
-- Recordzz (Wordkind) — Idempotent Reference Seed Data
-- =============================================================================
-- Seeds only required marketplace reference data (physical-transcription
-- service categories). Never seed fake writer profiles, portfolio photographs,
-- or reviews. `Assignments` is intentionally excluded.
-- =============================================================================

insert into public.service_categories (name, slug, is_active, sort_order)
values
  ('Physics practical records', 'physics-practical-records', true, 10),
  ('Chemistry practical records', 'chemistry-practical-records', true, 20),
  ('Electrical & electronics', 'electrical-electronics', true, 30),
  ('Mechanical records', 'mechanical-records', true, 40),
  ('Computer science records', 'computer-science-records', true, 50),
  ('Notes & fair copy', 'notes-fair-copy', true, 60),
  ('Diagrams & drawings', 'diagrams-drawings', true, 70),
  ('Project documentation', 'project-documentation', true, 80),
  ('Other handwriting', 'other-handwriting', true, 90)
on conflict (slug) do update set
  name = excluded.name,
  is_active = excluded.is_active,
  sort_order = excluded.sort_order;
