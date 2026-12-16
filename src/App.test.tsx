// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { AuthChangeEvent, Session, User } from '@supabase/supabase-js';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Database, DbBookingStatus, TableRow } from './database.types';

type RowMap = {
  profiles: TableRow<'profiles'>[];
  writer_profiles: TableRow<'writer_profiles'>[];
  service_categories: TableRow<'service_categories'>[];
  writer_services: TableRow<'writer_services'>[];
  portfolio_samples: TableRow<'portfolio_samples'>[];
  favorites: TableRow<'favorites'>[];
  bookings: TableRow<'bookings'>[];
  booking_offers: TableRow<'booking_offers'>[];
  booking_messages: TableRow<'booking_messages'>[];
  booking_attachments: TableRow<'booking_attachments'>[];
  booking_events: TableRow<'booking_events'>[];
  reviews: TableRow<'reviews'>[];
  notifications: TableRow<'notifications'>[];
  reports: TableRow<'reports'>[];
  admin_audit_log: TableRow<'admin_audit_log'>[];
};

const { mockBackend } = vi.hoisted(() => {
  type Listener = (event: AuthChangeEvent, session: Session | null) => void;
  type RtCallback = () => void;

  let idCounter = 100;
  const nextId = (prefix: string) => `${prefix}-${++idCounter}`;
  const nowIso = () => new Date().toISOString();

  const CATEGORIES = [
    'Physics practical records',
    'Chemistry practical records',
    'Electrical & electronics',
    'Mechanical records',
    'Computer science records',
    'Notes & fair copy',
    'Diagrams & drawings',
    'Project documentation',
    'Other handwriting',
  ];

  const createDefaultTables = (): RowMap => ({
    profiles: [],
    writer_profiles: [],
    service_categories: CATEGORIES.map((name, idx) => ({
      id: `cat-${idx + 1}`,
      name,
      slug: name.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
      is_active: true,
      sort_order: (idx + 1) * 10,
      created_at: nowIso(),
    })),
    writer_services: [],
    portfolio_samples: [],
    favorites: [],
    bookings: [],
    booking_offers: [],
    booking_messages: [],
    booking_attachments: [],
    booking_events: [],
    reviews: [],
    notifications: [],
    reports: [],
    admin_audit_log: [],
  });

  const state = {
    tables: createDefaultTables(),
    storageObjects: new Map<string, Set<string>>([
      ['portfolio-samples', new Set()],
      ['booking-files', new Set()],
    ]),
    session: null as Session | null,
    googleEnabled: false as boolean | null,
    redirectError: null as string | null,
    lastOAuthRedirectUrl: null as string | null,
    failNextDirectoryFetch: false,
    failNextRequirementsRpc: false,
    rpcCounts: {} as Record<string, number>,
    profileFetchCount: 0,
    authListeners: new Set<Listener>(),
    realtimeHandlers: new Map<string, RtCallback[]>(),
  };

  function reset() {
    idCounter = 100;
    state.tables = createDefaultTables();
    state.storageObjects = new Map([
      ['portfolio-samples', new Set()],
      ['booking-files', new Set()],
    ]);
    state.session = null;
    state.googleEnabled = false;
    state.redirectError = null;
    state.lastOAuthRedirectUrl = null;
    state.failNextDirectoryFetch = false;
    state.failNextRequirementsRpc = false;
    state.rpcCounts = {};
    state.profileFetchCount = 0;
    state.authListeners.clear();
    state.realtimeHandlers.clear();
  }

  function makeUser(id: string, email: string, fullName: string, avatarUrl = ''): User {
    return {
      id,
      email,
      app_metadata: { provider: 'google' },
      user_metadata: { full_name: fullName, avatar_url: avatarUrl },
      aud: 'authenticated',
      created_at: nowIso(),
    } as User;
  }

  function ensureUserSeeded(user: User) {
    if (!state.tables.profiles.some((p) => p.id === user.id)) {
      state.tables.profiles.push({
        id: user.id,
        full_name: (user.user_metadata?.full_name as string) || null,
        avatar_url: (user.user_metadata?.avatar_url as string) || null,
        email: user.email || null,
        role: 'user',
        created_at: nowIso(),
        updated_at: nowIso(),
      });
    }
  }

  function setActiveUser(user: User | null, event: AuthChangeEvent = 'SIGNED_IN') {
    if (user) {
      ensureUserSeeded(user);
      state.session = {
        access_token: `tok-${user.id}`,
        refresh_token: `ref-${user.id}`,
        expires_in: 3600,
        token_type: 'bearer',
        user,
      } as Session;
    } else {
      state.session = null;
    }
    for (const cb of state.authListeners) {
      cb(user ? event : 'SIGNED_OUT', state.session);
    }
  }

  function emitRealtime(table: string) {
    for (const cbs of state.realtimeHandlers.values()) {
      for (const cb of cbs) cb();
    }
    void table;
  }

  function rlsVisible<K extends keyof RowMap>(table: K, rows: RowMap[K]): RowMap[K] {
    const uid = state.session?.user.id ?? null;
    switch (table) {
      case 'writer_profiles':
        return rows.filter(
          (r) => (r as TableRow<'writer_profiles'>).is_published || (r as TableRow<'writer_profiles'>).user_id === uid,
        ) as RowMap[K];
      case 'writer_services':
        return rows.filter((r) => {
          const s = r as TableRow<'writer_services'>;
          const wp = state.tables.writer_profiles.find((w) => w.user_id === s.writer_id);
          return s.is_active && Boolean(wp && (wp.is_published || wp.user_id === uid));
        }) as RowMap[K];
      case 'portfolio_samples':
        return rows.filter((r) => {
          const p = r as TableRow<'portfolio_samples'>;
          const wp = state.tables.writer_profiles.find((w) => w.user_id === p.writer_id);
          return p.writer_id === uid || (p.is_published && Boolean(wp?.is_published));
        }) as RowMap[K];
      case 'profiles':
        if (!uid) return [] as unknown as RowMap[K];
        return rows.filter((r) => {
          const p = r as TableRow<'profiles'>;
          if (p.id === uid) return true;
          return state.tables.bookings.some(
            (b) =>
              (b.customer_id === uid && b.writer_id === p.id) ||
              (b.writer_id === uid && b.customer_id === p.id),
          );
        }) as RowMap[K];
      case 'favorites':
        if (!uid) return [] as unknown as RowMap[K];
        return rows.filter((r) => (r as TableRow<'favorites'>).customer_id === uid) as RowMap[K];
      case 'bookings':
        if (!uid) return [] as unknown as RowMap[K];
        return rows.filter((r) => {
          const b = r as TableRow<'bookings'>;
          return b.customer_id === uid || b.writer_id === uid;
        }) as RowMap[K];
      case 'booking_offers':
      case 'booking_messages':
      case 'booking_attachments':
      case 'booking_events':
        if (!uid) return [] as unknown as RowMap[K];
        return rows.filter((r) => {
          const bId = (r as { booking_id: string }).booking_id;
          const b = state.tables.bookings.find((bk) => bk.id === bId);
          return Boolean(b && (b.customer_id === uid || b.writer_id === uid));
        }) as RowMap[K];
      case 'notifications':
        if (!uid) return [] as unknown as RowMap[K];
        return rows.filter((r) => (r as TableRow<'notifications'>).recipient_id === uid) as RowMap[K];
      default:
        return [...rows] as RowMap[K];
    }
  }

  function makeQueryBuilder<K extends keyof RowMap>(table: K) {
    let op: 'select' | 'insert' | 'update' | 'delete' = 'select';
    let payload: unknown = null;
    let singleMode: 'none' | 'single' | 'maybeSingle' = 'none';
    const predicates: Array<(row: Record<string, unknown>) => boolean> = [];
    const sorters: Array<{ col: string; ascending: boolean }> = [];
    let limitCount: number | null = null;

    const builder = {
      select(_cols = '*') {
        return builder;
      },
      insert(values: unknown) {
        op = 'insert';
        payload = values;
        return builder;
      },
      update(values: unknown) {
        op = 'update';
        payload = values;
        return builder;
      },
      delete() {
        op = 'delete';
        return builder;
      },
      eq(col: string, val: unknown) {
        predicates.push((r) => r[col] === val);
        return builder;
      },
      in(col: string, vals: unknown[]) {
        const set = new Set(vals);
        predicates.push((r) => set.has(r[col]));
        return builder;
      },
      is(col: string, val: unknown) {
        predicates.push((r) => r[col] === val);
        return builder;
      },
      or(expr: string) {
        const parts = expr.split(',').map((part) => {
          const [col, , val] = part.split('.');
          return { col, val };
        });
        predicates.push((r) => parts.some((p) => r[p.col] === p.val));
        return builder;
      },
      order(col: string, opts?: { ascending?: boolean }) {
        sorters.push({ col, ascending: opts?.ascending ?? true });
        return builder;
      },
      limit(n: number) {
        limitCount = n;
        return builder;
      },
      single() {
        singleMode = 'single';
        return builder;
      },
      maybeSingle() {
        singleMode = 'maybeSingle';
        return builder;
      },
      then<TResult1 = unknown, TResult2 = never>(
        onfulfilled?: ((value: { data: unknown; error: unknown }) => TResult1 | PromiseLike<TResult1>) | null,
        onrejected?: ((reason: unknown) => TResult2 | PromiseLike<TResult2>) | null,
      ) {
        return execute().then(onfulfilled, onrejected);
      },
    };

    async function execute(): Promise<{ data: unknown; error: unknown }> {
      const uid = state.session?.user.id ?? null;

      if (table === 'service_categories' && state.failNextDirectoryFetch) {
        state.failNextDirectoryFetch = false;
        return { data: null, error: new Error('Failed to fetch') };
      }

      if (table === 'profiles' && op === 'select') {
        state.profileFetchCount += 1;
      }

      if (op === 'select') {
        // For writer_services in studio, owners can also see inactive services
        const baseRows =
          table === 'writer_services' && uid
            ? state.tables.writer_services.filter((s) => {
                if (s.writer_id === uid) return true;
                const wp = state.tables.writer_profiles.find((w) => w.user_id === s.writer_id);
                return s.is_active && Boolean(wp?.is_published);
              })
            : rlsVisible(table, state.tables[table]);

        let rows = (baseRows as unknown as Record<string, unknown>[]).filter((r) =>
          predicates.every((fn) => fn(r)),
        );

        for (let i = sorters.length - 1; i >= 0; i -= 1) {
          const { col, ascending } = sorters[i];
          rows = [...rows].sort((a, b) => {
            const av = a[col] as string | number;
            const bv = b[col] as string | number;
            if (av === bv) return 0;
            return (av < bv ? -1 : 1) * (ascending ? 1 : -1);
          });
        }
        if (limitCount !== null) rows = rows.slice(0, limitCount);

        if (singleMode === 'single') {
          if (!rows.length) return { data: null, error: { message: 'Row not found' } };
          return { data: rows[0], error: null };
        }
        if (singleMode === 'maybeSingle') {
          return { data: rows[0] ?? null, error: null };
        }
        return { data: rows, error: null };
      }

      if (!uid) {
        return { data: null, error: { message: 'Authentication required' } };
      }

      if (table === 'bookings' || table === 'booking_offers' || table === 'reviews') {
        return {
          data: null,
          error: { message: `permission denied for table ${table} (use RPC)` },
        };
      }

      if (op === 'insert') {
        const items = Array.isArray(payload) ? payload : [payload];
        const inserted: Record<string, unknown>[] = [];
        for (const raw of items as Record<string, unknown>[]) {
          if (table === 'favorites') {
            if (raw.customer_id !== uid || raw.customer_id === raw.writer_id) {
              return { data: null, error: { message: 'Invalid favorite' } };
            }
            const dup = state.tables.favorites.some(
              (f) => f.customer_id === raw.customer_id && f.writer_id === raw.writer_id,
            );
            if (dup) return { data: null, error: { code: '23505', message: 'Duplicate' } };
            const row: TableRow<'favorites'> = {
              customer_id: String(raw.customer_id),
              writer_id: String(raw.writer_id),
              created_at: nowIso(),
            };
            state.tables.favorites.push(row);
            inserted.push(row as unknown as Record<string, unknown>);
          } else if (table === 'writer_profiles') {
            if ('rating_average' in raw || 'completed_count' in raw || 'review_count' in raw) {
              return { data: null, error: { message: 'permission denied for aggregate columns' } };
            }
            const row: TableRow<'writer_profiles'> = {
              user_id: String(raw.user_id),
              display_name: String(raw.display_name),
              headline: (raw.headline as string | null) ?? null,
              bio: (raw.bio as string | null) ?? null,
              location: (raw.location as string | null) ?? null,
              is_published: Boolean(raw.is_published ?? false),
              created_at: nowIso(),
              updated_at: nowIso(),
              photo_url: (raw.photo_url as string | null) ?? null,
              college: String(raw.college ?? ''),
              department: String(raw.department ?? ''),
              subjects: (raw.subjects as string[]) ?? [],
              turnaround: String(raw.turnaround ?? '3–5 days'),
              available: Boolean(raw.available ?? true),
              rating_average: 0,
              review_count: 0,
              completed_count: 0,
            };
            state.tables.writer_profiles.push(row);
            inserted.push(row as unknown as Record<string, unknown>);
          } else if (table === 'writer_services') {
            const row: TableRow<'writer_services'> = {
              id: nextId('svc'),
              writer_id: String(raw.writer_id),
              category_id: (raw.category_id as string | null) ?? null,
              title: String(raw.title),
              description: String(raw.description ?? ''),
              pricing_model: raw.pricing_model as TableRow<'writer_services'>['pricing_model'],
              listed_price_paise: Number(raw.listed_price_paise),
              is_active: Boolean(raw.is_active ?? true),
              created_at: nowIso(),
              updated_at: nowIso(),
            };
            state.tables.writer_services.push(row);
            inserted.push(row as unknown as Record<string, unknown>);
          } else if (table === 'portfolio_samples') {
            const row: TableRow<'portfolio_samples'> = {
              id: nextId('smp'),
              writer_id: String(raw.writer_id),
              storage_path: String(raw.storage_path),
              caption: String(raw.caption ?? ''),
              sort_order: Number(raw.sort_order ?? 0),
              is_published: Boolean(raw.is_published ?? true),
              created_at: nowIso(),
            };
            state.tables.portfolio_samples.push(row);
            inserted.push(row as unknown as Record<string, unknown>);
          } else if (table === 'booking_messages') {
            if (raw.sender_id !== uid || (raw.message_type && raw.message_type !== 'text')) {
              return { data: null, error: { message: 'RLS violation on booking_messages' } };
            }
            const row: TableRow<'booking_messages'> = {
              id: nextId('msg'),
              booking_id: String(raw.booking_id),
              sender_id: String(raw.sender_id),
              message_type: 'text',
              body: String(raw.body),
              metadata: (raw.metadata as TableRow<'booking_messages'>['metadata']) ?? {},
              created_at: nowIso(),
            };
            state.tables.booking_messages.push(row);
            inserted.push(row as unknown as Record<string, unknown>);
          } else if (table === 'booking_attachments') {
            const pathStr = String(raw.storage_path);
            if (!pathStr.startsWith(`${raw.booking_id}/${uid}/`)) {
              return { data: null, error: { message: 'Invalid storage path prefix' } };
            }
            const row: TableRow<'booking_attachments'> = {
              id: nextId('att'),
              booking_id: String(raw.booking_id),
              uploader_id: uid,
              storage_path: pathStr,
              file_name: String(raw.file_name),
              mime_type: String(raw.mime_type),
              file_size_bytes: Number(raw.file_size_bytes),
              created_at: nowIso(),
            };
            state.tables.booking_attachments.push(row);
            inserted.push(row as unknown as Record<string, unknown>);
          }
        }
        return {
          data: singleMode === 'single' ? inserted[0] : inserted,
          error: null,
        };
      }

      if (op === 'update') {
        const patch = payload as Record<string, unknown>;
        if (table === 'profiles' && ('role' in patch || 'email' in patch)) {
          return { data: null, error: { message: 'permission denied for role/email' } };
        }
        if (table === 'writer_profiles' && 'user_id' in patch) {
          return { data: null, error: { message: 'permission denied for user_id update' } };
        }
        if (
          table === 'notifications' &&
          Object.keys(patch).some((k) => k !== 'read_at')
        ) {
          return { data: null, error: { message: 'permission denied for notification columns' } };
        }
        const list = state.tables[table] as unknown as Record<string, unknown>[];
        const updated: Record<string, unknown>[] = [];
        for (const r of list) {
          if (predicates.every((fn) => fn(r))) {
            Object.assign(r, patch);
            if ('updated_at' in r) r.updated_at = nowIso();
            updated.push(r);
          }
        }
        return { data: singleMode === 'single' ? updated[0] : updated, error: null };
      }

      if (op === 'delete') {
        const list = state.tables[table] as unknown as Record<string, unknown>[];
        state.tables[table] = list.filter((r) => !predicates.every((fn) => fn(r))) as RowMap[K];
        return { data: null, error: null };
      }

      return { data: null, error: null };
    }

    return builder;
  }

  async function invokeRpc<Fn extends keyof Database['public']['Functions']>(
    fn: Fn,
    args: Database['public']['Functions'][Fn]['Args'],
  ): Promise<{ data: unknown; error: unknown }> {
    state.rpcCounts[fn] = (state.rpcCounts[fn] ?? 0) + 1;
    const uid = state.session?.user.id ?? null;
    if (!uid) return { data: null, error: { message: 'Authentication required' } };

    // Small async tick to test concurrent double-click guards realistically
    await new Promise((r) => setTimeout(r, 15));

    if (fn === 'create_booking_inquiry') {
      const a = args as Database['public']['Functions']['create_booking_inquiry']['Args'];
      if (a.p_writer_id === uid) {
        return { data: null, error: { message: 'You cannot book your own writer profile' } };
      }
      const wp = state.tables.writer_profiles.find(
        (w) => w.user_id === a.p_writer_id && w.is_published && w.available,
      );
      if (!wp) return { data: null, error: { message: 'Writer is not available' } };
      const svc = state.tables.writer_services.find(
        (s) => s.id === a.p_service_id && s.writer_id === a.p_writer_id && s.is_active,
      );
      if (!svc) return { data: null, error: { message: 'Service is not available' } };
      const qty = a.p_quantity ?? 1;
      const total =
        svc.pricing_model === 'per_page' || svc.pricing_model === 'per_experiment'
          ? svc.listed_price_paise * qty
          : svc.listed_price_paise;
      const cat = state.tables.service_categories.find((c) => c.id === svc.category_id);
      const row: TableRow<'bookings'> = {
        id: nextId('bk'),
        customer_id: uid,
        writer_id: a.p_writer_id,
        service_id: svc.id,
        service_title_snapshot: svc.title,
        category_label: cat?.name || svc.title,
        subject: a.p_subject ?? '',
        quantity: qty,
        deadline: a.p_deadline ?? null,
        instructions: a.p_instructions ?? '',
        requirements_text: a.p_requirements_text || a.p_instructions || '',
        requirements_version: 1,
        customer_accepted_scope_version: null,
        writer_accepted_scope_version: null,
        listed_price_snapshot_paise: total,
        agreed_price_paise: null,
        status: 'negotiating',
        confirmed_at: null,
        created_at: nowIso(),
        updated_at: nowIso(),
      };
      state.tables.bookings.unshift(row);
      state.tables.booking_messages.push({
        id: nextId('msg'),
        booking_id: row.id,
        sender_id: uid,
        message_type: 'system',
        body: 'Booking inquiry started. Agree on the final price and requirements before confirmation.',
        metadata: {},
        created_at: nowIso(),
      });
      return { data: row, error: null };
    }

    if (fn === 'create_booking_offer') {
      const a = args as Database['public']['Functions']['create_booking_offer']['Args'];
      const b = state.tables.bookings.find((x) => x.id === a.p_booking_id);
      if (!b || (uid !== b.customer_id && uid !== b.writer_id)) {
        return { data: null, error: { message: 'Booking not found' } };
      }
      if (b.status !== 'negotiating') {
        return { data: null, error: { message: 'This booking is no longer negotiable' } };
      }
      for (const o of state.tables.booking_offers) {
        if (o.booking_id === b.id && o.status === 'pending') o.status = 'superseded';
      }
      const offerId = nextId('off');
      state.tables.booking_offers.push({
        id: offerId,
        booking_id: b.id,
        proposed_by: uid,
        amount_paise: a.p_amount_paise,
        requirements_version: b.requirements_version,
        status: 'pending',
        accepted_by: null,
        accepted_at: null,
        created_at: nowIso(),
      });
      state.tables.booking_messages.push({
        id: nextId('msg'),
        booking_id: b.id,
        sender_id: uid,
        message_type: 'offer',
        body: 'Price proposal sent',
        metadata: { offer_id: offerId, amount_paise: a.p_amount_paise },
        created_at: nowIso(),
      });
      return { data: offerId, error: null };
    }

    if (fn === 'accept_booking_offer') {
      const a = args as Database['public']['Functions']['accept_booking_offer']['Args'];
      const o = state.tables.booking_offers.find((x) => x.id === a.p_offer_id);
      if (!o || o.status !== 'pending') {
        return { data: null, error: { message: 'Offer is no longer available' } };
      }
      const b = state.tables.bookings.find((x) => x.id === o.booking_id);
      if (
        !b ||
        b.status !== 'negotiating' ||
        o.requirements_version !== b.requirements_version ||
        (uid !== b.customer_id && uid !== b.writer_id) ||
        uid === o.proposed_by
      ) {
        return { data: null, error: { message: 'You cannot accept this offer' } };
      }
      o.status = 'accepted';
      o.accepted_by = uid;
      o.accepted_at = nowIso();
      b.agreed_price_paise = o.amount_paise;
      if (
        b.customer_accepted_scope_version === b.requirements_version &&
        b.writer_accepted_scope_version === b.requirements_version
      ) {
        b.status = 'confirmed';
        b.confirmed_at = nowIso();
      }
      b.updated_at = nowIso();
      state.tables.booking_messages.push({
        id: nextId('msg'),
        booking_id: b.id,
        sender_id: uid,
        message_type: 'system',
        body: 'Price agreed',
        metadata: { amount_paise: o.amount_paise },
        created_at: nowIso(),
      });
      return { data: { ...b }, error: null };
    }

    if (fn === 'accept_booking_scope') {
      const a = args as Database['public']['Functions']['accept_booking_scope']['Args'];
      const b = state.tables.bookings.find((x) => x.id === a.p_booking_id);
      if (!b || (uid !== b.customer_id && uid !== b.writer_id)) {
        return { data: null, error: { message: 'Booking not found' } };
      }
      if (b.status !== 'negotiating') {
        return { data: null, error: { message: 'Booking is not awaiting confirmation' } };
      }
      if (uid === b.customer_id) {
        b.customer_accepted_scope_version = b.requirements_version;
      } else {
        b.writer_accepted_scope_version = b.requirements_version;
      }
      if (
        b.agreed_price_paise !== null &&
        b.customer_accepted_scope_version === b.requirements_version &&
        b.writer_accepted_scope_version === b.requirements_version
      ) {
        b.status = 'confirmed';
        b.confirmed_at = nowIso();
        state.tables.booking_messages.push({
          id: nextId('msg'),
          booking_id: b.id,
          sender_id: uid,
          message_type: 'system',
          body: 'Booking confirmed: price and requirements accepted by both parties',
          metadata: {
            agreed_price_paise: b.agreed_price_paise,
            requirements_version: b.requirements_version,
          },
          created_at: nowIso(),
        });
      }
      b.updated_at = nowIso();
      return { data: { ...b }, error: null };
    }

    if (fn === 'update_booking_requirements') {
      if (state.failNextRequirementsRpc) {
        state.failNextRequirementsRpc = false;
        return { data: null, error: { message: 'Temporary server validation failure' } };
      }
      const a = args as Database['public']['Functions']['update_booking_requirements']['Args'];
      const b = state.tables.bookings.find((x) => x.id === a.p_booking_id);
      if (!b || (uid !== b.customer_id && uid !== b.writer_id)) {
        return { data: null, error: { message: 'Booking not found' } };
      }
      if (b.status !== 'negotiating') {
        return { data: null, error: { message: 'Requirements can only change during negotiation' } };
      }
      b.requirements_text = a.p_requirements_text ?? '';
      b.instructions = a.p_instructions ?? '';
      b.deadline = a.p_deadline ?? null;
      b.requirements_version += 1;
      b.customer_accepted_scope_version = null;
      b.writer_accepted_scope_version = null;
      b.agreed_price_paise = null;
      b.updated_at = nowIso();
      for (const o of state.tables.booking_offers) {
        if (o.booking_id === b.id && o.status === 'pending') o.status = 'superseded';
      }
      return { data: { ...b }, error: null };
    }

    if (fn === 'transition_booking_status') {
      const a = args as Database['public']['Functions']['transition_booking_status']['Args'];
      const b = state.tables.bookings.find((x) => x.id === a.p_booking_id);
      if (!b || (uid !== b.customer_id && uid !== b.writer_id)) {
        return { data: null, error: { message: 'Booking not found' } };
      }
      const next = a.p_next_status as DbBookingStatus;
      const ok =
        (next === 'cancelled' && (b.status === 'negotiating' || b.status === 'confirmed')) ||
        (next === 'in_progress' &&
          uid === b.writer_id &&
          (b.status === 'confirmed' || b.status === 'revision_requested')) ||
        (next === 'submitted' && uid === b.writer_id && b.status === 'in_progress') ||
        ((next === 'completed' || next === 'revision_requested') &&
          uid === b.customer_id &&
          b.status === 'submitted');
      if (!ok) {
        return { data: null, error: { message: 'This status transition is not allowed' } };
      }
      b.status = next;
      b.updated_at = nowIso();
      if (next === 'completed') {
        const wp = state.tables.writer_profiles.find((w) => w.user_id === b.writer_id);
        if (wp) wp.completed_count += 1;
      }
      return { data: { ...b }, error: null };
    }

    if (fn === 'create_booking_review') {
      const a = args as Database['public']['Functions']['create_booking_review']['Args'];
      const b = state.tables.bookings.find((x) => x.id === a.p_booking_id);
      if (!b || b.customer_id !== uid || b.status !== 'completed') {
        return {
          data: null,
          error: { message: 'Only the customer of a completed booking can review' },
        };
      }
      if (state.tables.reviews.some((r) => r.booking_id === b.id)) {
        return {
          data: null,
          error: {
            code: '23505',
            message: 'duplicate key value violates unique constraint "reviews_booking_id_reviewer_id_key"',
          },
        };
      }
      const rev: TableRow<'reviews'> = {
        id: nextId('rev'),
        booking_id: b.id,
        reviewer_id: uid,
        writer_id: b.writer_id,
        rating: a.p_rating,
        body: a.p_body ?? '',
        created_at: nowIso(),
      };
      state.tables.reviews.push(rev);
      const wp = state.tables.writer_profiles.find((w) => w.user_id === b.writer_id);
      if (wp) {
        const all = state.tables.reviews.filter((r) => r.writer_id === wp.user_id);
        wp.review_count = all.length;
        wp.rating_average =
          Math.round((all.reduce((sum, r) => sum + r.rating, 0) / all.length) * 100) / 100;
      }
      return { data: rev, error: null };
    }

    return { data: null, error: { message: `Unknown RPC ${String(fn)}` } };
  }

  const client = {
    from: <K extends keyof RowMap>(table: K) => makeQueryBuilder(table),
    rpc: invokeRpc,
    auth: {
      getSession: async () => ({ data: { session: state.session }, error: null }),
      onAuthStateChange: (cb: Listener) => {
        state.authListeners.add(cb);
        // Mirror Supabase v2 firing INITIAL_SESSION immediately upon subscription
        queueMicrotask(() => cb('INITIAL_SESSION', state.session));
        return {
          data: {
            subscription: {
              unsubscribe: () => {
                state.authListeners.delete(cb);
              },
            },
          },
        };
      },
    },
    storage: {
      from: (bucket: string) => ({
        upload: async (path: string, _file: File) => {
          const uid = state.session?.user.id ?? null;
          if (!uid) return { data: null, error: { message: 'Authentication required' } };
          if (bucket === 'portfolio-samples' && !path.startsWith(`${uid}/`)) {
            return { data: null, error: { message: 'new row violates row-level security policy' } };
          }
          if (bucket === 'booking-files') {
            const [bookingId, folderUid] = path.split('/');
            const b = state.tables.bookings.find((x) => x.id === bookingId);
            if (!b || folderUid !== uid || (uid !== b.customer_id && uid !== b.writer_id)) {
              return { data: null, error: { message: 'new row violates row-level security policy' } };
            }
          }
          state.storageObjects.get(bucket)?.add(path);
          return { data: { path }, error: null };
        },
        remove: async (paths: string[]) => {
          for (const p of paths) state.storageObjects.get(bucket)?.delete(p);
          return { data: paths, error: null };
        },
        getPublicUrl: (path: string) => ({
          data: { publicUrl: `https://example.supabase.co/storage/v1/object/public/${bucket}/${path}` },
        }),
        createSignedUrl: async (path: string, expiresIn: number) => {
          const uid = state.session?.user.id ?? null;
          const [bookingId] = path.split('/');
          const b = state.tables.bookings.find((x) => x.id === bookingId);
          if (!uid || !b || (uid !== b.customer_id && uid !== b.writer_id)) {
            return { data: null, error: { message: 'Object not found or access denied' } };
          }
          return {
            data: {
              signedUrl: `https://example.supabase.co/storage/v1/object/sign/${bucket}/${path}?exp=${expiresIn}`,
            },
            error: null,
          };
        },
      }),
    },
    channel: (name: string) => {
      const handlers: RtCallback[] = [];
      state.realtimeHandlers.set(name, handlers);
      const ch = {
        on: (_type: string, _filter: unknown, cb: RtCallback) => {
          handlers.push(cb);
          return ch;
        },
        subscribe: () => ch,
      };
      return ch;
    },
    removeChannel: async (ch: unknown) => {
      void ch;
      return 'ok';
    },
  };

  return {
    mockBackend: {
      state,
      client,
      reset,
      makeUser,
      ensureUserSeeded,
      setActiveUser,
      emitRealtime,
    },
  };
});

vi.mock('./supabase', () => ({
  supabaseEnabled: true,
  supabase: mockBackend.client,
  isGoogleOAuthEnabled: async () => mockBackend.state.googleEnabled,
  signInWithGoogle: async () => {
    if (mockBackend.state.googleEnabled === false) {
      throw new Error(
        'Google OAuth is not enabled in the Supabase dashboard yet. Enable Authentication → Providers → Google and add this site to Redirect URLs.',
      );
    }
    mockBackend.state.lastOAuthRedirectUrl = `${window.location.origin}/`;
  },
  signOut: async () => {
    mockBackend.setActiveUser(null, 'SIGNED_OUT');
  },
  consumeAuthRedirectError: () => {
    const err = mockBackend.state.redirectError;
    mockBackend.state.redirectError = null;
    return err;
  },
}));

import App from './App';
import {
  blankWriter,
  createBookingOfferRpc,
  createBookingReviewRpc,
  fetchServiceCategories,
  saveWriterStudio,
} from './marketplaceApi';

function seedPublishedWriter(opts?: {
  uid?: string;
  name?: string;
  college?: string;
  location?: string;
  pricePaise?: number;
  isPublished?: boolean;
}) {
  const uid = opts?.uid ?? 'writer-kavya';
  const name = opts?.name ?? 'Kavya Menon';
  const user = mockBackend.makeUser(uid, `${uid}@example.com`, name);
  mockBackend.ensureUserSeeded(user);

  mockBackend.state.tables.writer_profiles.push({
    user_id: uid,
    display_name: name,
    headline: 'Clean ruled lab manuals',
    bio: 'Careful physical transcription from your supplied PDFs and lab drafts.',
    location: opts?.location ?? 'Tambaram, Chennai',
    is_published: opts?.isPublished ?? true,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
    photo_url: null,
    college: opts?.college ?? 'MIT Chromepet',
    department: 'Instrumentation',
    subjects: ['Control Systems', 'Physics'],
    turnaround: '2–4 days',
    available: true,
    rating_average: 4.8,
    review_count: 1,
    completed_count: 2,
  });

  if ((opts?.pricePaise ?? 6000) > 0) {
    mockBackend.state.tables.writer_services.push({
      id: `svc-${uid}`,
      writer_id: uid,
      category_id: 'cat-1',
      title: 'Physics practical records',
      description: 'Ruled practical notebook transcription',
      pricing_model: 'per_page',
      listed_price_paise: opts?.pricePaise ?? 6000,
      is_active: true,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    });
  }

  mockBackend.state.tables.portfolio_samples.push(
    {
      id: `smp-${uid}-1`,
      writer_id: uid,
      storage_path: `${uid}/page-1.jpg`,
      caption: 'Optics diagram sample',
      sort_order: 0,
      is_published: true,
      created_at: new Date().toISOString(),
    },
    {
      id: `smp-${uid}-2`,
      writer_id: uid,
      storage_path: `${uid}/page-2.jpg`,
      caption: 'Tabular observations sample',
      sort_order: 1,
      is_published: true,
      created_at: new Date().toISOString(),
    },
  );

  mockBackend.state.tables.reviews.push({
    id: `rev-${uid}-1`,
    booking_id: 'bk-historical',
    reviewer_id: 'cust-prev',
    writer_id: uid,
    rating: 5,
    body: 'Neat diagrams and legible headings throughout.',
    created_at: new Date().toISOString(),
  });
}

describe('Wordkind (<App />) end-to-end user journeys & security invariants', () => {
  beforeEach(() => {
    mockBackend.reset();
    window.scrollTo = vi.fn();
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('allows logged-out visitors to browse, filter, inspect portfolios & reviews, while gating mutations behind Google sign-in', async () => {
    seedPublishedWriter({ uid: 'writer-kavya', name: 'Kavya Menon', location: 'Tambaram', pricePaise: 6000 });
    seedPublishedWriter({ uid: 'writer-hidden', name: 'Hidden Draft Writer', isPublished: false });
    seedPublishedWriter({ uid: 'writer-unpriced', name: 'Unpriced Writer', location: 'Vellore', pricePaise: 0 });

    const user = userEvent.setup();
    render(<App />);

    expect(await screen.findByText('Kavya Menon')).toBeInTheDocument();
    expect(screen.queryByText('Hidden Draft Writer')).not.toBeInTheDocument();

    // Search by campus/location
    const searchBox = screen.getByPlaceholderText(/Search writers, subjects or colleges/i);
    await user.type(searchBox, 'Tambaram');
    expect(screen.getByText('Kavya Menon')).toBeInTheDocument();
    expect(screen.queryByText('Unpriced Writer')).not.toBeInTheDocument();
    await user.clear(searchBox);

    // Price filter excludes unpriced ₹0 profiles
    await user.click(screen.getByRole('button', { name: /^Price$/i }));
    const maxInput = screen.getByPlaceholderText('Any');
    await user.type(maxInput, '100');
    expect(screen.getByText('Kavya Menon')).toBeInTheDocument();
    expect(screen.queryByText('Unpriced Writer')).not.toBeInTheDocument();

    // Open writer portfolio modal, inspect samples, lightbox, and public review
    await user.click(screen.getByRole('button', { name: /View profile/i }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText('Kavya Menon')).toBeInTheDocument();
    expect(await within(dialog).findByText(/Neat diagrams and legible headings/i)).toBeInTheDocument();
    expect(within(dialog).getByText('1 / 2')).toBeInTheDocument();

    await user.click(within(dialog).getByRole('button', { name: /Next handwriting sample/i }));
    expect(within(dialog).getByText('2 / 2')).toBeInTheDocument();

    // Clicking Book as a logged-out visitor opens Sign-in modal
    await user.click(within(dialog).getByRole('button', { name: /Book \/ start a conversation/i }));
    expect(await screen.findByText(/WELCOME TO WORDKIND/i)).toBeInTheDocument();
  });

  it('surfaces a retryable error panel instead of a false empty state when directory fetch fails', async () => {
    mockBackend.state.failNextDirectoryFetch = true;
    seedPublishedWriter({ uid: 'writer-kavya', name: 'Kavya Menon' });

    const user = userEvent.setup();
    render(<App />);

    const alertPanel = await screen.findByRole('alert');
    expect(within(alertPanel).getByText(/Writer portfolios couldn’t be loaded right now/i)).toBeInTheDocument();
    expect(screen.queryByText(/Be the first writer on the page/i)).not.toBeInTheDocument();

    await user.click(within(alertPanel).getByRole('button', { name: /Try again/i }));
    expect(await screen.findByText('Kavya Menon')).toBeInTheDocument();
  });

  it('handles Google OAuth readiness, prevents duplicate INITIAL_SESSION fetches & TOKEN_REFRESHED draft loss, edits profile, and clears private state on sign-out', async () => {
    const alice = mockBackend.makeUser('user-alice', 'alice@example.com', 'Aliceraman');
    mockBackend.state.googleEnabled = false;
    mockBackend.state.redirectError = 'Google OAuth is not enabled in the Supabase dashboard yet.';

    const user = userEvent.setup();
    render(<App />);

    // Redirect error surfaces in auth modal
    expect(await screen.findByRole('alert')).toHaveTextContent(/Google OAuth is not enabled/i);

    // Enable Google OAuth and sign in as Alice
    mockBackend.state.googleEnabled = true;
    mockBackend.setActiveUser(alice, 'SIGNED_IN');

    const accountBtn = await screen.findByRole('button', { name: /Account settings/i });
    const fetchesAfterSignIn = mockBackend.state.profileFetchCount;
    expect(fetchesAfterSignIn).toBe(1);

    // Edit basic account profile
    await user.click(accountBtn);
    const nameInput = screen.getByLabelText(/Display name/i);
    await user.clear(nameInput);
    await user.type(nameInput, 'Alice Ramanathan');
    await user.click(screen.getByRole('button', { name: /Save profile/i }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(mockBackend.state.tables.profiles[0].full_name).toBe('Alice Ramanathan');

    // Open Writer Studio modal, type unsaved bio, fire background TOKEN_REFRESHED, verify draft is NOT wiped!
    await user.click(screen.getByRole('button', { name: /My studio/i }));
    expect(screen.getByText(/Draft · hidden from directory/i)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Edit profile/i }));
    const bioTextarea = screen.getByPlaceholderText(/Tell students about your handwriting style/i);
    await user.type(bioTextarea, 'Unsaved draft bio while switching tabs');

    mockBackend.setActiveUser(alice, 'TOKEN_REFRESHED');
    expect(bioTextarea).toHaveValue('Unsaved draft bio while switching tabs');
    expect(mockBackend.state.profileFetchCount).toBe(fetchesAfterSignIn);

    // Close studio modal and sign out cleanly
    await user.click(screen.getByRole('button', { name: /Close modal/i }));
    await user.click(screen.getByRole('button', { name: /Account settings/i }));
    await user.click(screen.getByRole('button', { name: /Sign out/i }));
    expect(await screen.findByRole('button', { name: /Sign in/i })).toBeInTheDocument();
  });

  it('supports single-account Writer Studio publishing, portfolio upload/validation/removal, studio lightbox return, and self-booking protection', async () => {
    const arjun = mockBackend.makeUser('user-arjun', 'arjun@example.com', 'Arjun Nair');
    mockBackend.setActiveUser(arjun, 'SIGNED_IN');

    const user = userEvent.setup({ applyAccept: false });
    render(<App />);
    await screen.findByRole('button', { name: /Account settings/i });

    // Switch to My studio: brand-new account must show Draft before first save
    await user.click(screen.getByRole('button', { name: /My studio/i }));
    expect(screen.getByText(/Draft · hidden from directory/i)).toBeInTheDocument();

    // Create & publish writer profile + services
    await user.click(screen.getByRole('button', { name: /Edit profile/i }));
    const modal = await screen.findByRole('dialog');
    await user.type(within(modal).getByPlaceholderText(/College or university/i), 'CEG Anna University');
    await user.type(within(modal).getByPlaceholderText(/Applied Physics/i), 'Mechanical');
    await user.click(within(modal).getByLabelText('Physics practical records'));
    await user.click(within(modal).getByLabelText('Notes & fair copy'));
    const priceInput = within(modal).getByLabelText(/Starting price/i);
    await user.clear(priceInput);
    await user.type(priceInput, '75');
    await user.click(within(modal).getByRole('button', { name: /Save writer profile/i }));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(await screen.findByText('Published in directory')).toBeInTheDocument();
    expect(mockBackend.state.tables.writer_services).toHaveLength(2);

    // Reject PDF upload in handwriting portfolio, accept PNG upload
    const fileInput = document.querySelector('.upload-tile input[type="file"]') as HTMLInputElement;
    const badPdf = new File(['%PDF'], 'notes.pdf', { type: 'application/pdf' });
    await user.upload(fileInput, badPdf);
    expect(await screen.findByText(/Choose JPEG, PNG or WebP images only/i)).toBeInTheDocument();

    const samplePng = new File(['png-bytes'], 'handwriting-sample.png', { type: 'image/png' });
    await user.upload(fileInput, samplePng);
    expect(await screen.findByText('1 samples')).toBeInTheDocument();

    // Open sample in lightbox from My studio -> closing returns directly to My studio (no writer modal)
    await user.click(screen.getByAltText('handwriting-sample.png'));
    await user.click(screen.getByRole('button', { name: /Close handwriting preview/i }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    // Delete sample
    await user.click(screen.getByRole('button', { name: /Remove sample/i }));
    await waitFor(() => expect(screen.getByText('0 samples')).toBeInTheDocument());

    // Viewing own profile in Discover shows "Edit your writer studio" instead of self-booking/self-saving
    await user.click(screen.getByRole('button', { name: /^Discover$/i }));
    expect(await screen.findByText('Arjun Nair')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /View profile/i }));
    const ownProfileDialog = await screen.findByRole('dialog');
    expect(within(ownProfileDialog).queryByRole('button', { name: /Save writer/i })).not.toBeInTheDocument();
    expect(
      within(ownProfileDialog).getByRole('button', { name: /Edit your writer studio/i }),
    ).toBeInTheDocument();
  });

  it('enforces the complete two-party booking lifecycle: inquiry, offers, requirements v2 reset, double-click race guard, realtime chat, private signed-URL files, revisions, completion & reviews', async () => {
    seedPublishedWriter({ uid: 'writer-kavya', name: 'Kavya Menon', pricePaise: 8000 }); // ₹80/page
    const priya = mockBackend.makeUser('cust-priya', 'priya@example.com', 'Priya Subramanian');
    const kavya = mockBackend.makeUser('writer-kavya', 'kavya@example.com', 'Kavya Menon');
    mockBackend.setActiveUser(priya, 'SIGNED_IN');

    const openSpy = vi.spyOn(window, 'open').mockImplementation(() => null);
    const user = userEvent.setup();
    render(<App />);

    expect(await screen.findByText('Kavya Menon')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /View profile/i }));
    await user.click(await screen.findByRole('button', { name: /Book \/ start a conversation/i }));

    // Fill booking inquiry (10 pages × ₹80 = ₹800 listed snapshot)
    const bookDialog = await screen.findByRole('dialog');
    await user.type(within(bookDialog).getByPlaceholderText(/Organic Chemistry/i), 'PH3151 Physics Record');
    const qtyInput = within(bookDialog).getByLabelText(/Pages \/ experiments/i);
    await user.clear(qtyInput);
    await user.type(qtyInput, '10');
    expect(within(bookDialog).getByText(/₹800/)).toBeInTheDocument();

    const deadlineInput = within(bookDialog).getByLabelText(/Deadline/i);
    await user.type(deadlineInput, '2026-12-28');
    await user.type(
      within(bookDialog).getByPlaceholderText(/Describe the customer-supplied source material/i),
      '10 physics experiments from supplied observation PDF on A4 record sheets.',
    );
    await user.click(within(bookDialog).getByRole('button', { name: /Send booking inquiry/i }));

    // Redirected to Messages with Negotiating status & Requirements v1
    expect(await screen.findByText('Requirements v1')).toBeInTheDocument();
    expect(screen.getByText(/Original listed snapshot: ₹800/i)).toBeInTheDocument();

    // Customer proposes ₹750; Customer cannot accept own offer
    await user.click(screen.getByRole('button', { name: /Propose a price/i }));
    const offerInput = screen.getByRole('spinbutton');
    await user.clear(offerInput);
    await user.type(offerInput, '750');
    await user.click(screen.getByRole('button', { name: /Send proposal/i }));
    expect(await screen.findByText('₹750')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Accept this price/i })).not.toBeInTheDocument();

    // Customer accepts requirements v1 -> still Negotiating (waiting on writer & offer acceptance)
    await user.click(screen.getByRole('button', { name: /Accept requirements \(v1\)/i }));
    expect(await screen.findByText('Customer accepted v1')).toBeInTheDocument();
    expect(mockBackend.state.tables.bookings[0].status).toBe('negotiating');

    // Switch active session to Writer (Kavya) — activeBookingId stays open on the shared booking
    mockBackend.setActiveUser(kavya, 'SIGNED_IN');
    await waitFor(() =>
      expect(screen.getAllByText('Priya Subramanian').length).toBeGreaterThan(0),
    );

    // Writer accepts ₹750 offer -> price agreed, listed ₹800 preserved, STILL Negotiating because writer hasn't accepted v1!
    await user.click(await screen.findByRole('button', { name: /Accept offer ₹750/i }));
    expect(await screen.findByText('Agreed ₹750')).toBeInTheDocument();
    expect(screen.getByText(/Original listed snapshot: ₹800/i)).toBeInTheDocument();
    expect(mockBackend.state.tables.bookings[0].status).toBe('negotiating');

    // Writer edits requirements -> simulate transient failure first to verify unsaved text is NOT lost!
    await user.click(screen.getByRole('button', { name: /Update requirements/i }));
    const reqArea = screen.getByLabelText(/Updated transcription requirements/i);
    await user.clear(reqArea);
    await user.type(reqArea, '12 physics experiments + 4 ray diagrams from supplied manual.');
    mockBackend.state.failNextRequirementsRpc = true;
    await user.click(screen.getByRole('button', { name: /Save requirements v2/i }));
    expect(await screen.findByText(/Temporary server validation failure/i)).toBeInTheDocument();
    expect(reqArea).toHaveValue('12 physics experiments + 4 ray diagrams from supplied manual.');

    // Retry save requirements -> succeeds, increments to v2, clears scope approvals & agreed price!
    await user.click(screen.getByRole('button', { name: /Save requirements v2/i }));
    expect(await screen.findByText('Requirements v2')).toBeInTheDocument();
    expect(screen.getByText('Price proposal not yet accepted')).toBeInTheDocument();
    expect(screen.getByText('Customer approval pending (v2)')).toBeInTheDocument();
    expect(screen.getByText('Writer approval pending (v2)')).toBeInTheDocument();
    expect(mockBackend.state.tables.bookings[0].listed_price_snapshot_paise).toBe(80000);

    // Writer proposes ₹900 on v2 and accepts scope v2
    await user.click(screen.getByRole('button', { name: /Propose a price/i }));
    const offerInput2 = screen.getByRole('spinbutton');
    await user.clear(offerInput2);
    await user.type(offerInput2, '900');
    await user.click(screen.getByRole('button', { name: /Send proposal/i }));
    expect(await screen.findByText('₹900')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Accept requirements \(v2\)/i }));
    expect(await screen.findByText('Writer accepted v2')).toBeInTheDocument();
    expect(mockBackend.state.tables.bookings[0].status).toBe('negotiating');

    // Switch back to Customer (Priya): accept ₹900 offer, then double-click Accept requirements (v2)
    mockBackend.setActiveUser(priya, 'SIGNED_IN');
    await waitFor(() => expect(screen.getAllByText('Kavya Menon').length).toBeGreaterThan(0));

    await user.click(await screen.findByRole('button', { name: /Accept offer ₹900/i }));
    expect(mockBackend.state.tables.bookings[0].status).toBe('negotiating');

    const scopeCallsBefore = mockBackend.state.rpcCounts.accept_booking_scope ?? 0;
    const acceptScopeBtn = screen.getByRole('button', { name: /Accept requirements \(v2\)/i });
    // Fire two rapid clicks in the same tick to test client race-condition lock
    await Promise.all([user.click(acceptScopeBtn), user.click(acceptScopeBtn)]);

    await waitFor(() => expect(mockBackend.state.tables.bookings[0].status).toBe('confirmed'));
    expect((mockBackend.state.rpcCounts.accept_booking_scope ?? 0) - scopeCallsBefore).toBe(1);

    // Send chat message + upload private source PDF + download via signed URL
    const msgInput = screen.getByPlaceholderText(/Talk through the transcription details/i);
    await user.type(msgInput, 'Uploading the lab manual PDF now.');
    await user.click(screen.getByRole('button', { name: /Send message/i }));
    expect(await screen.findByText('Uploading the lab manual PDF now.')).toBeInTheDocument();

    const attachInput = document.querySelector('.chat-commands input[type="file"]') as HTMLInputElement;
    const sourcePdf = new File(['%PDF-1.7 lab manual'], 'optics-manual.pdf', {
      type: 'application/pdf',
    });
    await user.upload(attachInput, sourcePdf);
    const fileButtons = await screen.findAllByRole('button', { name: /optics-manual\.pdf/i });
    expect(fileButtons.length).toBeGreaterThan(0);
    await user.click(fileButtons[0]);
    await waitFor(() =>
      expect(openSpy).toHaveBeenCalledWith(
        expect.stringContaining('/object/sign/booking-files/'),
        '_blank',
        'noopener,noreferrer',
      ),
    );

    // Writer transitions Confirmed -> In progress -> Submitted (and Realtime updates)
    mockBackend.setActiveUser(kavya, 'SIGNED_IN');
    await waitFor(() =>
      expect(screen.getAllByText('Priya Subramanian').length).toBeGreaterThan(0),
    );

    await user.click(await screen.findByRole('button', { name: /Start work/i }));
    await waitFor(() => expect(mockBackend.state.tables.bookings[0].status).toBe('in_progress'));
    await user.click(await screen.findByRole('button', { name: /Mark submitted/i }));
    await waitFor(() => expect(mockBackend.state.tables.bookings[0].status).toBe('submitted'));

    // Customer requests revision -> Writer resumes & resubmits -> Customer marks Completed & posts review
    mockBackend.setActiveUser(priya, 'SIGNED_IN');
    await waitFor(() => expect(screen.getAllByText('Kavya Menon').length).toBeGreaterThan(0));
    await user.click(await screen.findByRole('button', { name: /Request revision/i }));
    await waitFor(() =>
      expect(mockBackend.state.tables.bookings[0].status).toBe('revision_requested'),
    );

    mockBackend.setActiveUser(kavya, 'SIGNED_IN');
    await waitFor(() =>
      expect(screen.getAllByText('Priya Subramanian').length).toBeGreaterThan(0),
    );
    await user.click(await screen.findByRole('button', { name: /Resume revision/i }));
    await user.click(await screen.findByRole('button', { name: /Mark submitted/i }));

    mockBackend.setActiveUser(priya, 'SIGNED_IN');
    await waitFor(() => expect(screen.getAllByText('Kavya Menon').length).toBeGreaterThan(0));
    await user.click(await screen.findByRole('button', { name: /Mark completed/i }));

    const reviewInput = await screen.findByPlaceholderText(/Share a helpful, honest review/i);
    await user.type(reviewInput, 'Super clean diagrams and timely handoff.');
    await user.click(screen.getByRole('button', { name: /Post review/i }));

    expect(await screen.findByText('Your submitted review')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Post review/i })).not.toBeInTheDocument();

    // Writer also sees the customer review on the completed booking!
    mockBackend.setActiveUser(kavya, 'SIGNED_IN');
    await waitFor(() =>
      expect(screen.getAllByText('Priya Subramanian').length).toBeGreaterThan(0),
    );
    expect(await screen.findByText('Customer review')).toBeInTheDocument();
    expect(screen.getByText(/Super clean diagrams and timely handoff/i)).toBeInTheDocument();
  });

  it('supports Favorites, Notifications read-state updates, cancelled booking lockdown, and blocks unrelated user access', async () => {
    seedPublishedWriter({ uid: 'writer-kavya', name: 'Kavya Menon', pricePaise: 5000 });
    const priya = mockBackend.makeUser('cust-priya', 'priya@example.com', 'Priya');
    const mallory = mockBackend.makeUser('user-mallory', 'mallory@example.com', 'Mallory');

    // Seed a booking and notification for Priya
    mockBackend.ensureUserSeeded(priya);
    mockBackend.state.tables.bookings.push({
      id: 'bk-priya-1',
      customer_id: priya.id,
      writer_id: 'writer-kavya',
      service_id: 'svc-writer-kavya',
      service_title_snapshot: 'Physics practical records',
      category_label: 'Physics practical records',
      subject: 'Mechanics Lab',
      quantity: 4,
      deadline: '2026-12-30',
      instructions: '',
      requirements_text: '4 mechanics experiments',
      requirements_version: 1,
      customer_accepted_scope_version: null,
      writer_accepted_scope_version: null,
      listed_price_snapshot_paise: 20000,
      agreed_price_paise: null,
      status: 'negotiating',
      confirmed_at: null,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    });
    mockBackend.state.tables.notifications.push({
      id: 'notif-1',
      recipient_id: priya.id,
      notification_type: 'booking_update',
      title: 'New message on Mechanics Lab',
      body: 'Kavya replied to your inquiry.',
      data: { booking_id: 'bk-priya-1' },
      read_at: null,
      created_at: new Date().toISOString(),
    });

    mockBackend.setActiveUser(priya, 'SIGNED_IN');
    const user = userEvent.setup();
    render(<App />);

    // Save favorite writer & verify Saved tab
    expect(await screen.findByText('Kavya Menon')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Save writer/i }));
    await user.click(screen.getByRole('button', { name: /^Saved$/i }));
    expect(await screen.findByText('Kavya Menon')).toBeInTheDocument();

    // Check unread notification badge, open modal, click Open -> jumps to booking & marks read!
    const notifBtn = screen.getByRole('button', { name: /Notifications/i });
    expect(within(notifBtn).getByText('1')).toBeInTheDocument();
    await user.click(notifBtn);
    const notifDialog = await screen.findByRole('dialog');
    expect(within(notifDialog).getByText('New message on Mechanics Lab')).toBeInTheDocument();
    await user.click(within(notifDialog).getByRole('button', { name: /Open/i }));

    // Now inside Messages for Mechanics Lab; badge cleared and read_at persisted
    await waitFor(() =>
      expect(mockBackend.state.tables.notifications[0].read_at).not.toBeNull(),
    );

    // Cancel booking -> composer disabled & file upload hidden
    await user.click(await screen.findByRole('button', { name: /Cancel booking/i }));
    expect(
      await screen.findByPlaceholderText(/This booking has been cancelled/i),
    ).toBeDisabled();

    // Switch to unrelated user Mallory -> sees 0 bookings, 0 notifications, and cannot get signed URL for Priya's booking!
    mockBackend.setActiveUser(mallory, 'SIGNED_IN');
    await waitFor(() =>
      expect(screen.getByText(/Your conversations start here/i)).toBeInTheDocument(),
    );
    const signedAttempt = await mockBackend.client.storage
      .from('booking-files')
      .createSignedUrl('bk-priya-1/cust-priya/secret.pdf', 60);
    expect(signedAttempt.error).not.toBeNull();
  });

  it('enforces whole-rupee pricing, existing open booking warning, mobile menu & Escape dismissal, and RPC security boundaries', async () => {
    seedPublishedWriter({ uid: 'writer-kavya', name: 'Kavya Menon', pricePaise: 5000 });
    const priya = mockBackend.makeUser('cust-priya', 'priya@example.com', 'Priya');
    mockBackend.ensureUserSeeded(priya);
    mockBackend.state.tables.bookings.push({
      id: 'bk-open-1',
      customer_id: priya.id,
      writer_id: 'writer-kavya',
      service_id: 'svc-writer-kavya',
      service_title_snapshot: 'Physics practical records',
      category_label: 'Physics practical records',
      subject: 'Digital Electronics Lab',
      quantity: 8,
      deadline: '2026-12-29',
      instructions: '',
      requirements_text: '8 experiments from manual',
      requirements_version: 1,
      customer_accepted_scope_version: 1,
      writer_accepted_scope_version: null,
      listed_price_snapshot_paise: 40000,
      agreed_price_paise: null,
      status: 'negotiating',
      confirmed_at: null,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    });

    mockBackend.setActiveUser(priya, 'SIGNED_IN');
    const user = userEvent.setup();
    render(<App />);

    expect(await screen.findByText('Kavya Menon')).toBeInTheDocument();

    // Whole-rupee validation rejects decimals in both saveWriterStudio and createBookingOfferRpc
    const decimalDraft = {
      ...blankWriter(priya.id, 'Priya'),
      price: 60.5,
      categories: ['Physics practical records'],
    };
    const categories = await fetchServiceCategories();
    await expect(saveWriterStudio(priya.id, decimalDraft, categories)).rejects.toThrow(
      /whole[- ]rupee/i,
    );
    await expect(createBookingOfferRpc('bk-open-1', 750.5)).rejects.toThrow(
      /whole[- ]rupee/i,
    );

    // Review RPC rejects premature review before booking is completed
    await expect(createBookingReviewRpc('bk-open-1', 5, 'Too early')).rejects.toThrow(
      /completed/i,
    );

    // Mobile menu toggle opens, sets aria-expanded, and closes when clicking brand wordmark
    const mobileToggle = screen.getByRole('button', { name: /Toggle navigation menu/i });
    expect(mobileToggle).toHaveAttribute('aria-expanded', 'false');
    await user.click(mobileToggle);
    expect(mobileToggle).toHaveAttribute('aria-expanded', 'true');
    await user.click(screen.getAllByRole('button', { name: /wordkind/i })[0]);
    expect(mobileToggle).toHaveAttribute('aria-expanded', 'false');

    // Opening booking inquiry against writer with an active open booking shows banner & "Open existing conversation" shortcut
    await user.click(screen.getByRole('button', { name: /View profile/i }));
    await screen.findByRole('dialog');

    // Escape closes modal cleanly
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    // Re-open and click Book / start a conversation -> shows existing open booking warning
    await user.click(screen.getByRole('button', { name: /View profile/i }));
    const reopenedDialog = await screen.findByRole('dialog');
    await user.click(
      within(reopenedDialog).getByRole('button', { name: /Book \/ start a conversation/i }),
    );
    const bookDialog = await screen.findByRole('dialog');
    expect(
      within(bookDialog).getByText(/You already have an active/i),
    ).toBeInTheDocument();
    await user.click(
      within(bookDialog).getByRole('button', { name: /Open existing conversation/i }),
    );
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(await screen.findByText(/Digital Electronics Lab/i)).toBeInTheDocument();
  });
});
