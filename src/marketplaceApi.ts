import { supabase } from './supabase';
import type {
  DbBookingStatus,
  DbMessageType,
  DbOfferStatus,
  DbPricingModel,
  Json,
  TableRow,
} from './database.types';
import {
  bookingStatusFromDb,
  bookingStatusToDb,
  buildBookingAttachmentPath,
  buildPortfolioStoragePath,
  DEFAULT_SERVICE_CATEGORIES,
  paiseToRupees,
  pricingModelFromDb,
  pricingModelToDb,
  rupeesToPaise,
  validateBookingAttachmentFile,
  validatePortfolioImageFile,
  type BookingStatusLabel,
  type PricingModel,
} from './domain';

export type ServiceCategory = {
  id: string;
  name: string;
  slug: string;
  sortOrder: number;
};

export type Sample = {
  id?: string;
  url: string;
  path?: string;
  caption: string;
  sortOrder?: number;
};

export type WriterServiceItem = {
  id: string;
  categoryId: string | null;
  categoryName: string;
  title: string;
  description: string;
  pricingModel: DbPricingModel;
  pricingLabel: PricingModel;
  listedPricePaise: number;
  priceRupees: number;
  isActive: boolean;
};

export type Writer = {
  uid: string;
  name: string;
  photo: string;
  headline: string;
  college: string;
  department: string;
  bio: string;
  categories: string[];
  subjects: string[];
  samples: Sample[];
  services: WriterServiceItem[];
  serviceDescription: string;
  price: number;
  pricing: PricingModel;
  turnaround: string;
  available: boolean;
  isPublished: boolean;
  location: string;
  rating: number;
  reviews: number;
  completed: number;
};

export type BookingOfferItem = {
  id: string;
  bookingId: string;
  proposedBy: string;
  amountPaise: number;
  amountRupees: number;
  requirementsVersion: number;
  status: DbOfferStatus;
  acceptedBy: string | null;
  acceptedAt: string | null;
  createdAt: string;
};

export type BookingAttachmentItem = {
  id: string;
  bookingId: string;
  uploaderId: string;
  storagePath: string;
  fileName: string;
  mimeType: string;
  fileSizeBytes: number;
  createdAt: string;
};

export type BookingMessageItem = {
  id: string;
  by: string;
  senderName: string;
  text: string;
  time: string;
  createdAt: string;
  type: DbMessageType;
  offerId?: string;
  amountPaise?: number;
  amountRupees?: number;
  attachmentPath?: string;
  attachmentName?: string;
};

export type Booking = {
  id: string;
  customerUid: string;
  writerUid: string;
  writerName: string;
  customerName: string;
  serviceId: string | null;
  serviceTitle: string;
  category: string;
  subject: string;
  quantity: number;
  deadline: string;
  instructions: string;
  requirementsText: string;
  requirementsVersion: number;
  customerAcceptedScopeVersion: number | null;
  writerAcceptedScopeVersion: number | null;
  listedPricePaise: number;
  listedPriceRupees: number;
  agreedPricePaise: number | null;
  agreedPriceRupees: number | null;
  statusDb: DbBookingStatus;
  status: BookingStatusLabel;
  confirmedAt: string | null;
  createdAt: string;
  updatedAt: string;
  offers: BookingOfferItem[];
  messages: BookingMessageItem[];
  attachments: BookingAttachmentItem[];
  existingReview: { rating: number; body: string } | null;
};

export type PublicReviewItem = {
  id: string;
  rating: number;
  body: string;
  reviewerUid: string;
  createdAt: string;
};

export type NotificationItem = {
  id: string;
  recipientId: string;
  type: string;
  title: string;
  body: string;
  bookingId?: string;
  readAt: string | null;
  createdAt: string;
  timeLabel: string;
};

export function blankWriter(uid: string, name: string, photo = ''): Writer {
  return {
    uid,
    name: name || 'Your name',
    photo,
    headline: '',
    college: '',
    department: '',
    bio: '',
    categories: [],
    subjects: [],
    samples: [],
    services: [],
    serviceDescription: '',
    price: 0,
    pricing: 'Per page',
    turnaround: '3–5 days',
    available: true,
    isPublished: false,
    location: '',
    rating: 0,
    reviews: 0,
    completed: 0,
  };
}

function requireSupabase() {
  if (!supabase) {
    throw new Error('Supabase is not configured. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.');
  }
  return supabase;
}

function formatMessageTime(isoString: string): string {
  try {
    const d = new Date(isoString);
    return d.toLocaleString('en-IN', {
      day: 'numeric',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return isoString;
  }
}

export function fallbackServiceCategories(): ServiceCategory[] {
  return DEFAULT_SERVICE_CATEGORIES.map((name, idx) => ({
    id: `fallback-${idx + 1}`,
    name,
    slug: name.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
    sortOrder: (idx + 1) * 10,
  }));
}

export async function fetchServiceCategories(): Promise<ServiceCategory[]> {
  if (!supabase) return fallbackServiceCategories();
  const { data, error } = await supabase
    .from('service_categories')
    .select('id, name, slug, sort_order')
    .eq('is_active', true)
    .order('sort_order', { ascending: true })
    .order('name', { ascending: true });

  if (error) throw error;
  const rows = (data ?? []).filter((row) => row.name.toLowerCase() !== 'assignments');
  if (!rows.length) return fallbackServiceCategories();
  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    slug: row.slug,
    sortOrder: row.sort_order,
  }));
}

export async function fetchBasicUserProfile(
  userId: string,
): Promise<{ id: string; fullName: string | null; avatarUrl: string | null } | null> {
  const client = requireSupabase();
  const { data, error } = await client
    .from('profiles')
    .select('id, full_name, avatar_url')
    .eq('id', userId)
    .maybeSingle();

  if (error) throw error;
  if (!data) return null;
  return {
    id: data.id,
    fullName: data.full_name,
    avatarUrl: data.avatar_url,
  };
}

export async function updateBasicUserProfile(
  userId: string,
  updates: { fullName: string; avatarUrl?: string | null },
): Promise<void> {
  const client = requireSupabase();
  const trimmedName = updates.fullName.trim().slice(0, 120);
  const { error } = await client
    .from('profiles')
    .update({
      full_name: trimmedName || null,
      ...(updates.avatarUrl !== undefined ? { avatar_url: updates.avatarUrl?.trim() || null } : {}),
    })
    .eq('id', userId);
  if (error) throw error;
}

function mapWriterFromRows(
  wp: TableRow<'writer_profiles'>,
  services: TableRow<'writer_services'>[],
  samples: TableRow<'portfolio_samples'>[],
  categoryMap: Map<string, string>,
): Writer {
  const client = requireSupabase();
  const activeServices: WriterServiceItem[] = services
    .filter((s) => s.is_active)
    .map((s) => {
      const catName = (s.category_id && categoryMap.get(s.category_id)) || s.title;
      return {
        id: s.id,
        categoryId: s.category_id,
        categoryName: catName,
        title: s.title,
        description: s.description || '',
        pricingModel: s.pricing_model,
        pricingLabel: pricingModelFromDb(s.pricing_model),
        listedPricePaise: s.listed_price_paise,
        priceRupees: paiseToRupees(s.listed_price_paise),
        isActive: s.is_active,
      };
    })
    .filter((s) => s.categoryName.toLowerCase() !== 'assignments');

  const sortedByPrice = [...activeServices].sort(
    (a, b) => a.listedPricePaise - b.listedPricePaise,
  );
  const primaryService = sortedByPrice[0];
  const uniqueCategories = Array.from(new Set(activeServices.map((s) => s.categoryName)));

  const mappedSamples: Sample[] = samples.map((sample) => {
    const { data } = client.storage.from('portfolio-samples').getPublicUrl(sample.storage_path);
    return {
      id: sample.id,
      url: data.publicUrl,
      path: sample.storage_path,
      caption: sample.caption || 'Handwriting sample',
      sortOrder: sample.sort_order,
    };
  });

  return {
    uid: wp.user_id,
    name: wp.display_name,
    photo: wp.photo_url || '',
    headline: wp.headline || '',
    college: wp.college || '',
    department: wp.department || '',
    bio: wp.bio || '',
    categories: uniqueCategories,
    subjects: wp.subjects || [],
    samples: mappedSamples,
    services: activeServices,
    serviceDescription: primaryService?.description || '',
    price: primaryService ? primaryService.priceRupees : 0,
    pricing: primaryService ? primaryService.pricingLabel : 'Per page',
    turnaround: wp.turnaround || '3–5 days',
    available: wp.available,
    isPublished: wp.is_published,
    location: wp.location || '',
    rating: Number(wp.rating_average) || 0,
    reviews: wp.review_count || 0,
    completed: wp.completed_count || 0,
  };
}

export async function fetchPublicWriters(categories: ServiceCategory[]): Promise<Writer[]> {
  if (!supabase) return [];
  const categoryMap = new Map(categories.map((c) => [c.id, c.name]));

  const [profilesRes, servicesRes, samplesRes] = await Promise.all([
    supabase
      .from('writer_profiles')
      .select('*')
      .eq('is_published', true)
      .order('updated_at', { ascending: false }),
    supabase
      .from('writer_services')
      .select('*')
      .eq('is_active', true)
      .order('created_at', { ascending: true }),
    supabase
      .from('portfolio_samples')
      .select('*')
      .eq('is_published', true)
      .order('sort_order', { ascending: true })
      .order('created_at', { ascending: true }),
  ]);

  if (profilesRes.error) throw profilesRes.error;
  if (servicesRes.error) throw servicesRes.error;
  if (samplesRes.error) throw samplesRes.error;

  const servicesByWriter = new Map<string, TableRow<'writer_services'>[]>();
  for (const s of servicesRes.data ?? []) {
    const list = servicesByWriter.get(s.writer_id) ?? [];
    list.push(s);
    servicesByWriter.set(s.writer_id, list);
  }

  const samplesByWriter = new Map<string, TableRow<'portfolio_samples'>[]>();
  for (const sample of samplesRes.data ?? []) {
    const list = samplesByWriter.get(sample.writer_id) ?? [];
    list.push(sample);
    samplesByWriter.set(sample.writer_id, list);
  }

  return (profilesRes.data ?? []).map((wp) =>
    mapWriterFromRows(
      wp,
      servicesByWriter.get(wp.user_id) ?? [],
      samplesByWriter.get(wp.user_id) ?? [],
      categoryMap,
    ),
  );
}

export async function fetchOwnWriterStudio(
  userId: string,
  fallbackName: string,
  fallbackPhoto: string,
  categories: ServiceCategory[],
): Promise<{ writer: Writer; exists: boolean }> {
  const client = requireSupabase();
  const categoryMap = new Map(categories.map((c) => [c.id, c.name]));

  const [wpRes, servicesRes, samplesRes] = await Promise.all([
    client.from('writer_profiles').select('*').eq('user_id', userId).maybeSingle(),
    client
      .from('writer_services')
      .select('*')
      .eq('writer_id', userId)
      .order('created_at', { ascending: true }),
    client
      .from('portfolio_samples')
      .select('*')
      .eq('writer_id', userId)
      .order('sort_order', { ascending: true })
      .order('created_at', { ascending: true }),
  ]);

  if (wpRes.error) throw wpRes.error;
  if (servicesRes.error) throw servicesRes.error;
  if (samplesRes.error) throw samplesRes.error;

  if (!wpRes.data) {
    return {
      writer: blankWriter(userId, fallbackName, fallbackPhoto),
      exists: false,
    };
  }

  return {
    writer: mapWriterFromRows(
      wpRes.data,
      servicesRes.data ?? [],
      samplesRes.data ?? [],
      categoryMap,
    ),
    exists: true,
  };
}

async function ensureWriterProfileRow(
  userId: string,
  displayName: string,
  photoUrl: string,
): Promise<void> {
  const client = requireSupabase();
  const { data: existing, error: selectErr } = await client
    .from('writer_profiles')
    .select('user_id')
    .eq('user_id', userId)
    .maybeSingle();
  if (selectErr) throw selectErr;
  if (existing) return;

  const safeName = (displayName || 'Student writer').trim().slice(0, 80) || 'Student writer';
  const { error: insertErr } = await client.from('writer_profiles').insert({
    user_id: userId,
    display_name: safeName,
    photo_url: photoUrl || null,
    is_published: false,
    available: true,
  });
  if (insertErr) throw insertErr;
}

export async function saveWriterStudio(
  userId: string,
  draft: Writer,
  categories: ServiceCategory[],
): Promise<Writer> {
  const client = requireSupabase();
  const displayName = draft.name.trim().slice(0, 80);
  if (!displayName) {
    throw new Error('Enter your writer display name.');
  }

  const validCategories = draft.categories.filter((c) => c.toLowerCase() !== 'assignments');
  if (draft.isPublished && validCategories.length === 0) {
    throw new Error('Select at least one transcription service category to publish your profile.');
  }

  const hasServices = validCategories.length > 0;
  const listedPricePaise = hasServices ? rupeesToPaise(Number(draft.price)) : 0;
  const dbPricingModel = pricingModelToDb(draft.pricing);

  const writerPayload = {
    display_name: displayName,
    headline: draft.headline.trim().slice(0, 120) || null,
    bio: draft.bio.trim().slice(0, 2000) || null,
    location: draft.location.trim().slice(0, 120) || null,
    is_published: draft.isPublished,
    photo_url: draft.photo || null,
    college: draft.college.trim(),
    department: draft.department.trim(),
    subjects: draft.subjects.map((s) => s.trim()).filter(Boolean),
    turnaround: draft.turnaround.trim() || '3–5 days',
    available: draft.available,
  };

  // Keep the immutable ownership key out of UPDATE: the live database
  // intentionally grants writers no UPDATE privilege on writer_profiles.user_id.
  await ensureWriterProfileRow(userId, displayName, draft.photo);
  const { error: profileUpdateErr } = await client
    .from('writer_profiles')
    .update(writerPayload)
    .eq('user_id', userId);
  if (profileUpdateErr) throw profileUpdateErr;

  await updateBasicUserProfile(userId, { fullName: displayName });

  const { data: existingServices, error: existingErr } = await client
    .from('writer_services')
    .select('*')
    .eq('writer_id', userId);
  if (existingErr) throw existingErr;

  const categoryByName = new Map(categories.map((c) => [c.name, c]));
  const keptServiceIds = new Set<string>();
  const serviceDescription = draft.serviceDescription.trim();

  for (const catName of validCategories) {
    const matchedCategory = categoryByName.get(catName);
    const categoryId =
      matchedCategory && !matchedCategory.id.startsWith('fallback-') ? matchedCategory.id : null;

    const existingMatch = (existingServices ?? []).find(
      (s) => (categoryId && s.category_id === categoryId) || s.title === catName,
    );

    if (existingMatch) {
      keptServiceIds.add(existingMatch.id);
      const { error: updErr } = await client
        .from('writer_services')
        .update({
          category_id: categoryId,
          title: catName,
          description: serviceDescription,
          pricing_model: dbPricingModel,
          listed_price_paise: listedPricePaise,
          is_active: true,
        })
        .eq('id', existingMatch.id)
        .eq('writer_id', userId);
      if (updErr) throw updErr;
    } else {
      const { data: inserted, error: insErr } = await client
        .from('writer_services')
        .insert({
          writer_id: userId,
          category_id: categoryId,
          title: catName,
          description: serviceDescription,
          pricing_model: dbPricingModel,
          listed_price_paise: listedPricePaise,
          is_active: true,
        })
        .select('id')
        .single();
      if (insErr) throw insErr;
      if (inserted) keptServiceIds.add(inserted.id);
    }
  }

  const staleIds = (existingServices ?? [])
    .filter((s) => s.is_active && !keptServiceIds.has(s.id))
    .map((s) => s.id);

  if (staleIds.length > 0) {
    const { error: deactivateErr } = await client
      .from('writer_services')
      .update({ is_active: false })
      .in('id', staleIds)
      .eq('writer_id', userId);
    if (deactivateErr) throw deactivateErr;
  }

  const { writer } = await fetchOwnWriterStudio(userId, displayName, draft.photo, categories);
  return writer;
}

export async function uploadWriterPortfolioSamples(
  userId: string,
  displayName: string,
  photoUrl: string,
  currentSampleCount: number,
  files: File[],
): Promise<Sample[]> {
  const client = requireSupabase();
  for (const file of files) {
    const errMsg = validatePortfolioImageFile(file);
    if (errMsg) throw new Error(errMsg);
  }

  await ensureWriterProfileRow(userId, displayName, photoUrl);

  const added: Sample[] = [];
  for (let i = 0; i < files.length; i += 1) {
    const file = files[i];
    const storagePath = buildPortfolioStoragePath(userId, file.name, Date.now() + i);
    const { error: uploadErr } = await client.storage
      .from('portfolio-samples')
      .upload(storagePath, file, {
        contentType: file.type,
        upsert: false,
      });
    if (uploadErr) throw uploadErr;

    const { data: row, error: dbErr } = await client
      .from('portfolio_samples')
      .insert({
        writer_id: userId,
        storage_path: storagePath,
        caption: file.name,
        sort_order: currentSampleCount + i,
        is_published: true,
      })
      .select('*')
      .single();

    if (dbErr) {
      await client.storage.from('portfolio-samples').remove([storagePath]);
      throw dbErr;
    }

    const { data: pubUrl } = client.storage.from('portfolio-samples').getPublicUrl(storagePath);
    added.push({
      id: row.id,
      url: pubUrl.publicUrl,
      path: storagePath,
      caption: row.caption,
      sortOrder: row.sort_order,
    });
  }

  return added;
}

export async function removeWriterPortfolioSample(userId: string, sample: Sample): Promise<void> {
  const client = requireSupabase();
  if (sample.id) {
    const { error: dbErr } = await client
      .from('portfolio_samples')
      .delete()
      .eq('id', sample.id)
      .eq('writer_id', userId);
    if (dbErr) throw dbErr;
  } else if (sample.path) {
    const { error: dbErr } = await client
      .from('portfolio_samples')
      .delete()
      .eq('storage_path', sample.path)
      .eq('writer_id', userId);
    if (dbErr) throw dbErr;
  }

  if (sample.path) {
    const { error: storageErr } = await client.storage
      .from('portfolio-samples')
      .remove([sample.path]);
    if (storageErr) throw storageErr;
  }
}

export async function fetchUserFavorites(userId: string): Promise<string[]> {
  const client = requireSupabase();
  const { data, error } = await client
    .from('favorites')
    .select('writer_id')
    .eq('customer_id', userId);
  if (error) throw error;
  return (data ?? []).map((row) => row.writer_id);
}

export async function setWriterFavorite(
  userId: string,
  writerId: string,
  shouldFavorite: boolean,
): Promise<void> {
  const client = requireSupabase();
  if (userId === writerId) {
    throw new Error('You cannot bookmark your own writer profile.');
  }
  if (shouldFavorite) {
    const { error } = await client
      .from('favorites')
      .insert({ customer_id: userId, writer_id: writerId });
    if (error && error.code !== '23505') throw error;
  } else {
    const { error } = await client
      .from('favorites')
      .delete()
      .eq('customer_id', userId)
      .eq('writer_id', writerId);
    if (error) throw error;
  }
}

function parseMetadataObject(meta: Json): Record<string, unknown> {
  if (meta && typeof meta === 'object' && !Array.isArray(meta)) {
    return meta as Record<string, unknown>;
  }
  return {};
}

export async function fetchUserBookingsBundle(userId: string): Promise<Booking[]> {
  const client = requireSupabase();
  const { data: bookingRows, error: bookingErr } = await client
    .from('bookings')
    .select('*')
    .or(`customer_id.eq.${userId},writer_id.eq.${userId}`)
    .order('updated_at', { ascending: false });

  if (bookingErr) throw bookingErr;
  if (!bookingRows?.length) return [];

  const bookingIds = bookingRows.map((b) => b.id);
  const writerIds = Array.from(new Set(bookingRows.map((b) => b.writer_id)));
  const participantIds = Array.from(
    new Set(bookingRows.flatMap((b) => [b.customer_id, b.writer_id])),
  );

  const [offersRes, messagesRes, attachmentsRes, reviewsRes, writerProfilesRes, basicProfilesRes] =
    await Promise.all([
      client
        .from('booking_offers')
        .select('*')
        .in('booking_id', bookingIds)
        .order('created_at', { ascending: true }),
      client
        .from('booking_messages')
        .select('*')
        .in('booking_id', bookingIds)
        .order('created_at', { ascending: true }),
      client
        .from('booking_attachments')
        .select('*')
        .in('booking_id', bookingIds)
        .order('created_at', { ascending: true }),
      client
        .from('reviews')
        .select('booking_id, rating, body')
        .in('booking_id', bookingIds),
      client
        .from('writer_profiles')
        .select('user_id, display_name, photo_url')
        .in('user_id', writerIds),
      client
        .from('profiles')
        .select('id, full_name, avatar_url')
        .in('id', participantIds),
    ]);

  if (offersRes.error) throw offersRes.error;
  if (messagesRes.error) throw messagesRes.error;
  if (attachmentsRes.error) throw attachmentsRes.error;
  if (reviewsRes.error) throw reviewsRes.error;

  const writerNameMap = new Map<string, string>();
  for (const wp of writerProfilesRes.data ?? []) {
    if (wp.display_name) writerNameMap.set(wp.user_id, wp.display_name);
  }

  const profileNameMap = new Map<string, string>();
  for (const p of basicProfilesRes.data ?? []) {
    if (p.full_name) profileNameMap.set(p.id, p.full_name);
  }

  const offersByBooking = new Map<string, BookingOfferItem[]>();
  for (const o of offersRes.data ?? []) {
    const list = offersByBooking.get(o.booking_id) ?? [];
    list.push({
      id: o.id,
      bookingId: o.booking_id,
      proposedBy: o.proposed_by,
      amountPaise: o.amount_paise,
      amountRupees: paiseToRupees(o.amount_paise),
      requirementsVersion: o.requirements_version,
      status: o.status,
      acceptedBy: o.accepted_by,
      acceptedAt: o.accepted_at,
      createdAt: o.created_at,
    });
    offersByBooking.set(o.booking_id, list);
  }

  const attachmentsByBooking = new Map<string, BookingAttachmentItem[]>();
  for (const a of attachmentsRes.data ?? []) {
    const list = attachmentsByBooking.get(a.booking_id) ?? [];
    list.push({
      id: a.id,
      bookingId: a.booking_id,
      uploaderId: a.uploader_id,
      storagePath: a.storage_path,
      fileName: a.file_name,
      mimeType: a.mime_type,
      fileSizeBytes: a.file_size_bytes,
      createdAt: a.created_at,
    });
    attachmentsByBooking.set(a.booking_id, list);
  }

  const reviewByBooking = new Map<string, { rating: number; body: string }>();
  for (const r of reviewsRes.data ?? []) {
    reviewByBooking.set(r.booking_id, { rating: r.rating, body: r.body });
  }

  const rawMessagesByBooking = new Map<string, TableRow<'booking_messages'>[]>();
  for (const m of messagesRes.data ?? []) {
    const list = rawMessagesByBooking.get(m.booking_id) ?? [];
    list.push(m);
    rawMessagesByBooking.set(m.booking_id, list);
  }

  return bookingRows.map((b) => {
    const writerName =
      writerNameMap.get(b.writer_id) || profileNameMap.get(b.writer_id) || 'Writer';
    const customerName =
      profileNameMap.get(b.customer_id) || writerNameMap.get(b.customer_id) || 'Customer';

    const resolveSenderName = (senderId: string) => {
      if (senderId === b.writer_id) return writerName;
      if (senderId === b.customer_id) return customerName;
      return profileNameMap.get(senderId) || 'Participant';
    };

    const messages: BookingMessageItem[] = (rawMessagesByBooking.get(b.id) ?? []).map((m) => {
      const meta = parseMetadataObject(m.metadata);
      const amountPaise =
        typeof meta.amount_paise === 'number'
          ? meta.amount_paise
          : typeof meta.agreed_price_paise === 'number'
            ? meta.agreed_price_paise
            : undefined;
      return {
        id: m.id,
        by: m.sender_id,
        senderName: resolveSenderName(m.sender_id),
        text: m.body,
        time: formatMessageTime(m.created_at),
        createdAt: m.created_at,
        type: m.message_type,
        offerId: typeof meta.offer_id === 'string' ? meta.offer_id : undefined,
        amountPaise,
        amountRupees: amountPaise !== undefined ? paiseToRupees(amountPaise) : undefined,
        attachmentPath:
          typeof meta.storage_path === 'string' ? meta.storage_path : undefined,
        attachmentName:
          typeof meta.file_name === 'string' ? meta.file_name : undefined,
      };
    });

    return {
      id: b.id,
      customerUid: b.customer_id,
      writerUid: b.writer_id,
      writerName,
      customerName,
      serviceId: b.service_id,
      serviceTitle: b.service_title_snapshot,
      category: b.category_label || b.service_title_snapshot,
      subject: b.subject,
      quantity: b.quantity,
      deadline: b.deadline || '',
      instructions: b.instructions || '',
      requirementsText: b.requirements_text || '',
      requirementsVersion: b.requirements_version,
      customerAcceptedScopeVersion: b.customer_accepted_scope_version,
      writerAcceptedScopeVersion: b.writer_accepted_scope_version,
      listedPricePaise: b.listed_price_snapshot_paise,
      listedPriceRupees: paiseToRupees(b.listed_price_snapshot_paise),
      agreedPricePaise: b.agreed_price_paise,
      agreedPriceRupees:
        b.agreed_price_paise !== null ? paiseToRupees(b.agreed_price_paise) : null,
      statusDb: b.status,
      status: bookingStatusFromDb(b.status),
      confirmedAt: b.confirmed_at,
      createdAt: b.created_at,
      updatedAt: b.updated_at,
      offers: offersByBooking.get(b.id) ?? [],
      messages,
      attachments: attachmentsByBooking.get(b.id) ?? [],
      existingReview: reviewByBooking.get(b.id) ?? null,
    };
  });
}

export async function createBookingInquiryRpc(params: {
  writerId: string;
  serviceId: string;
  subject: string;
  quantity: number;
  deadline: string;
  instructions: string;
  requirementsText: string;
}): Promise<TableRow<'bookings'>> {
  const client = requireSupabase();
  const { data, error } = await client.rpc('create_booking_inquiry', {
    p_writer_id: params.writerId,
    p_service_id: params.serviceId,
    p_subject: params.subject.trim(),
    p_quantity: params.quantity,
    p_deadline: params.deadline || null,
    p_instructions: params.instructions.trim(),
    p_requirements_text: params.requirementsText.trim(),
  });
  if (error) throw error;
  return data;
}

export async function createBookingOfferRpc(
  bookingId: string,
  amountRupees: number,
): Promise<string> {
  const client = requireSupabase();
  const amountPaise = rupeesToPaise(Number(amountRupees));
  const { data, error } = await client.rpc('create_booking_offer', {
    p_booking_id: bookingId,
    p_amount_paise: amountPaise,
  });
  if (error) throw error;
  return data;
}

export async function acceptBookingOfferRpc(offerId: string): Promise<TableRow<'bookings'>> {
  const client = requireSupabase();
  const { data, error } = await client.rpc('accept_booking_offer', {
    p_offer_id: offerId,
  });
  if (error) throw error;
  return data;
}

export async function acceptBookingScopeRpc(bookingId: string): Promise<TableRow<'bookings'>> {
  const client = requireSupabase();
  const { data, error } = await client.rpc('accept_booking_scope', {
    p_booking_id: bookingId,
  });
  if (error) throw error;
  return data;
}

export async function updateBookingRequirementsRpc(params: {
  bookingId: string;
  requirementsText: string;
  instructions: string;
  deadline: string;
}): Promise<TableRow<'bookings'>> {
  const client = requireSupabase();
  const { data, error } = await client.rpc('update_booking_requirements', {
    p_booking_id: params.bookingId,
    p_requirements_text: params.requirementsText.trim(),
    p_instructions: params.instructions.trim(),
    p_deadline: params.deadline || null,
  });
  if (error) throw error;
  return data;
}

export async function transitionBookingStatusRpc(
  bookingId: string,
  nextStatusLabel: BookingStatusLabel,
): Promise<TableRow<'bookings'>> {
  const client = requireSupabase();
  const nextStatusDb = bookingStatusToDb(nextStatusLabel);
  const { data, error } = await client.rpc('transition_booking_status', {
    p_booking_id: bookingId,
    p_next_status: nextStatusDb,
  });
  if (error) throw error;
  return data;
}

export async function createBookingReviewRpc(
  bookingId: string,
  rating: number,
  body: string,
): Promise<TableRow<'reviews'>> {
  const client = requireSupabase();
  const { data, error } = await client.rpc('create_booking_review', {
    p_booking_id: bookingId,
    p_rating: rating,
    p_body: body.trim(),
  });
  if (error) throw error;
  return data;
}

export async function sendBookingTextMessage(
  bookingId: string,
  senderId: string,
  text: string,
): Promise<void> {
  const client = requireSupabase();
  const trimmed = text.trim();
  if (!trimmed) return;
  if (trimmed.length > 4000) {
    throw new Error('Message must be 4,000 characters or fewer.');
  }
  const { error } = await client.from('booking_messages').insert({
    booking_id: bookingId,
    sender_id: senderId,
    message_type: 'text',
    body: trimmed,
  });
  if (error) throw error;
}

export async function uploadBookingAttachmentFile(
  bookingId: string,
  uploaderId: string,
  file: File,
): Promise<void> {
  const client = requireSupabase();
  const validationErr = validateBookingAttachmentFile(file);
  if (validationErr) throw new Error(validationErr);

  const storagePath = buildBookingAttachmentPath(bookingId, uploaderId, file.name);

  const { error: uploadErr } = await client.storage
    .from('booking-files')
    .upload(storagePath, file, {
      contentType: file.type,
      upsert: false,
    });
  if (uploadErr) throw uploadErr;

  const { data: attachmentRow, error: attachErr } = await client
    .from('booking_attachments')
    .insert({
      booking_id: bookingId,
      uploader_id: uploaderId,
      storage_path: storagePath,
      file_name: file.name,
      mime_type: file.type,
      file_size_bytes: file.size,
    })
    .select('*')
    .single();

  if (attachErr) {
    await client.storage.from('booking-files').remove([storagePath]);
    throw attachErr;
  }

  const { error: msgErr } = await client.from('booking_messages').insert({
    booking_id: bookingId,
    sender_id: uploaderId,
    message_type: 'text',
    body: `Shared a file: ${file.name}`,
    metadata: {
      attachment_id: attachmentRow.id,
      storage_path: storagePath,
      file_name: file.name,
      mime_type: file.type,
      file_size_bytes: file.size,
    },
  });
  if (msgErr) throw msgErr;
}

export async function createBookingAttachmentSignedUrl(storagePath: string): Promise<string> {
  const client = requireSupabase();
  const { data, error } = await client.storage
    .from('booking-files')
    .createSignedUrl(storagePath, 60);
  if (error || !data?.signedUrl) {
    throw error ?? new Error('Could not generate a download link for this file.');
  }
  return data.signedUrl;
}

export async function fetchPublicWriterReviews(writerId: string): Promise<PublicReviewItem[]> {
  if (!supabase) return [];
  const { data, error } = await supabase
    .from('reviews')
    .select('id, rating, body, reviewer_id, created_at')
    .eq('writer_id', writerId)
    .order('created_at', { ascending: false })
    .limit(10);
  if (error) throw error;
  return (data ?? []).map((r) => ({
    id: r.id,
    rating: r.rating,
    body: r.body,
    reviewerUid: r.reviewer_id,
    createdAt: r.created_at,
  }));
}

export async function fetchUserNotifications(userId: string): Promise<NotificationItem[]> {
  const client = requireSupabase();
  const { data, error } = await client
    .from('notifications')
    .select('*')
    .eq('recipient_id', userId)
    .order('created_at', { ascending: false })
    .limit(30);
  if (error) throw error;

  return (data ?? []).map((n) => {
    const meta = parseMetadataObject(n.data);
    return {
      id: n.id,
      recipientId: n.recipient_id,
      type: n.notification_type,
      title: n.title,
      body: n.body || '',
      bookingId: typeof meta.booking_id === 'string' ? meta.booking_id : undefined,
      readAt: n.read_at,
      createdAt: n.created_at,
      timeLabel: formatMessageTime(n.created_at),
    };
  });
}

export async function markNotificationRead(
  userId: string,
  notificationId: string,
): Promise<string> {
  const client = requireSupabase();
  const readAt = new Date().toISOString();
  const { error } = await client
    .from('notifications')
    .update({ read_at: readAt })
    .eq('id', notificationId)
    .eq('recipient_id', userId);
  if (error) throw error;
  return readAt;
}

export async function markAllNotificationsRead(userId: string): Promise<string> {
  const client = requireSupabase();
  const readAt = new Date().toISOString();
  const { error } = await client
    .from('notifications')
    .update({ read_at: readAt })
    .eq('recipient_id', userId)
    .is('read_at', null);
  if (error) throw error;
  return readAt;
}
