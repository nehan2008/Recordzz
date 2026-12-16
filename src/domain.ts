import type { DbBookingStatus, DbOfferStatus, DbPricingModel } from './database.types';

export type PricingModel = 'Per page' | 'Per experiment' | 'Per record' | 'Custom quotation';

export type BookingStatusLabel =
  | 'Negotiating'
  | 'Confirmed'
  | 'In progress'
  | 'Submitted'
  | 'Revision requested'
  | 'Completed'
  | 'Cancelled';

/**
 * Physical transcription service categories (customer supplies source material;
 * writer physically transcribes it). Misleading "Assignments" category is excluded.
 */
export const DEFAULT_SERVICE_CATEGORIES = [
  'Physics practical records',
  'Chemistry practical records',
  'Electrical & electronics',
  'Mechanical records',
  'Computer science records',
  'Notes & fair copy',
  'Diagrams & drawings',
  'Project documentation',
  'Other handwriting',
] as const;

export const PLATFORM_COMMISSION_RATE = 0.1; // 10% platform commission, not GST
export const MAX_PORTFOLIO_IMAGE_BYTES = 10 * 1024 * 1024; // 10 MB
export const MAX_BOOKING_ATTACHMENT_BYTES = 15 * 1024 * 1024; // 15 MB
export const MAX_PAISE_AMOUNT = 100_000_000; // ₹10,00,000 in paise (matches DB constraint)

export const ALLOWED_PORTFOLIO_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
] as const;

export const ALLOWED_BOOKING_FILE_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'application/pdf',
  'text/plain',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
] as const;

const PRICING_TO_DB: Record<PricingModel, DbPricingModel> = {
  'Per page': 'per_page',
  'Per experiment': 'per_experiment',
  'Per record': 'per_record',
  'Custom quotation': 'custom_quote',
};

const DB_TO_PRICING: Record<DbPricingModel, PricingModel> = {
  per_page: 'Per page',
  per_experiment: 'Per experiment',
  per_record: 'Per record',
  custom_quote: 'Custom quotation',
};

export function pricingModelToDb(model: PricingModel): DbPricingModel {
  return PRICING_TO_DB[model] ?? 'per_page';
}

export function pricingModelFromDb(model: string): PricingModel {
  return DB_TO_PRICING[model as DbPricingModel] ?? 'Per page';
}

const STATUS_TO_LABEL: Record<DbBookingStatus, BookingStatusLabel> = {
  negotiating: 'Negotiating',
  confirmed: 'Confirmed',
  in_progress: 'In progress',
  submitted: 'Submitted',
  revision_requested: 'Revision requested',
  completed: 'Completed',
  cancelled: 'Cancelled',
};

const LABEL_TO_STATUS: Record<BookingStatusLabel, DbBookingStatus> = {
  Negotiating: 'negotiating',
  Confirmed: 'confirmed',
  'In progress': 'in_progress',
  Submitted: 'submitted',
  'Revision requested': 'revision_requested',
  Completed: 'completed',
  Cancelled: 'cancelled',
};

export function bookingStatusFromDb(status: string): BookingStatusLabel {
  return STATUS_TO_LABEL[status as DbBookingStatus] ?? 'Negotiating';
}

export function bookingStatusToDb(label: BookingStatusLabel): DbBookingStatus {
  return LABEL_TO_STATUS[label];
}

/** Convert a positive whole-rupee amount to integer paise within database bounds. */
export function rupeesToPaise(rupees: number): number {
  if (!Number.isSafeInteger(rupees) || rupees < 1) {
    throw new Error('Enter a positive whole-rupee amount (at least ₹1).');
  }
  const paise = rupees * 100;
  if (!Number.isSafeInteger(paise) || paise > MAX_PAISE_AMOUNT) {
    throw new Error('Amount exceeds the maximum supported limit of ₹10,00,000.');
  }
  return paise;
}

/** Convert integer paise from the database to rupees for display. */
export function paiseToRupees(paise: number): number {
  if (!Number.isFinite(paise) || paise < 0) {
    throw new Error('Paise amount must be a non-negative number.');
  }
  return Math.round(paise) / 100;
}

export function formatRupeesFromPaise(paise: number): string {
  const rupees = paiseToRupees(paise);
  return Number.isInteger(rupees)
    ? rupees.toLocaleString('en-IN')
    : rupees.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

/** Listed unit rates are multiplied for page/experiment scopes; record/quotation prices are total quoted starting amounts. */
export function computeListedTotal(price: number, quantity: number, model: PricingModel): number {
  if (!Number.isSafeInteger(price) || price < 1) {
    throw new Error('Price must be a positive whole-rupee amount');
  }
  if (!Number.isSafeInteger(quantity) || quantity < 1) {
    throw new Error('Quantity must be at least one');
  }
  const total = model === 'Per page' || model === 'Per experiment' ? price * quantity : price;
  if (!Number.isSafeInteger(total) || total > 10_000_000) {
    throw new Error('Booking total is outside the supported range');
  }
  return total;
}

export function computeListedTotalPaise(
  listedPricePaise: number,
  quantity: number,
  model: DbPricingModel,
): number {
  if (!Number.isSafeInteger(listedPricePaise) || listedPricePaise <= 0) {
    throw new Error('Listed price in paise must be positive');
  }
  if (!Number.isSafeInteger(quantity) || quantity < 1 || quantity > 10_000) {
    throw new Error('Quantity must be between 1 and 10,000');
  }
  const total =
    model === 'per_page' || model === 'per_experiment'
      ? listedPricePaise * quantity
      : listedPricePaise;
  if (!Number.isSafeInteger(total) || total > MAX_PAISE_AMOUNT) {
    throw new Error('Calculated price is outside the supported range');
  }
  return total;
}

export type NegotiationSnapshot = {
  status: DbBookingStatus;
  customerId: string;
  writerId: string;
  listedPriceSnapshotPaise: number;
  agreedPricePaise: number | null;
  requirementsVersion: number;
  customerAcceptedScopeVersion: number | null;
  writerAcceptedScopeVersion: number | null;
};

export type OfferSnapshot = {
  id: string;
  proposedBy: string;
  amountPaise: number;
  requirementsVersion: number;
  status: DbOfferStatus;
  acceptedBy: string | null;
};

export type ConfirmationEvaluation = {
  hasAgreedPrice: boolean;
  customerAcceptedCurrentScope: boolean;
  writerAcceptedCurrentScope: boolean;
  isReadyToConfirm: boolean;
  effectiveStatus: DbBookingStatus;
};

/**
 * Evaluates whether a negotiating booking has satisfied BOTH conditions required for confirmation:
 * 1. An accepted price proposal (`agreedPricePaise > 0`).
 * 2. Explicit acceptance of the exact current `requirementsVersion` by BOTH customer and writer.
 */
export function evaluateBookingConfirmation(booking: NegotiationSnapshot): ConfirmationEvaluation {
  const hasAgreedPrice =
    typeof booking.agreedPricePaise === 'number' && booking.agreedPricePaise > 0;
  const customerAcceptedCurrentScope =
    booking.customerAcceptedScopeVersion === booking.requirementsVersion;
  const writerAcceptedCurrentScope =
    booking.writerAcceptedScopeVersion === booking.requirementsVersion;
  const isReadyToConfirm =
    hasAgreedPrice && customerAcceptedCurrentScope && writerAcceptedCurrentScope;

  const effectiveStatus: DbBookingStatus =
    booking.status === 'negotiating' && isReadyToConfirm ? 'confirmed' : booking.status;

  return {
    hasAgreedPrice,
    customerAcceptedCurrentScope,
    writerAcceptedCurrentScope,
    isReadyToConfirm,
    effectiveStatus,
  };
}

/**
 * Only the counterparty on an active negotiating booking may accept a pending offer
 * that belongs to the current `requirementsVersion`.
 */
export function canAcceptOffer(
  offer: OfferSnapshot,
  booking: NegotiationSnapshot,
  viewerId: string,
): boolean {
  if (!viewerId) return false;
  const isParticipant = viewerId === booking.customerId || viewerId === booking.writerId;
  if (!isParticipant) return false;
  if (booking.status !== 'negotiating') return false;
  if (offer.status !== 'pending') return false;
  if (offer.requirementsVersion !== booking.requirementsVersion) return false;
  if (offer.proposedBy === viewerId) return false;
  return true;
}

/**
 * Mirrors `private.accept_booking_offer`: records agreed price, does NOT confirm
 * unless both participants have already accepted the current `requirementsVersion`.
 * Never overwrites `listedPriceSnapshotPaise`.
 */
export function simulateAcceptOffer(
  booking: NegotiationSnapshot,
  offers: OfferSnapshot[],
  offerId: string,
  actorId: string,
): { booking: NegotiationSnapshot; offers: OfferSnapshot[] } {
  const target = offers.find((o) => o.id === offerId);
  if (!target || !canAcceptOffer(target, booking, actorId)) {
    throw new Error('You cannot accept this offer');
  }
  const nextOffers = offers.map((o) =>
    o.id === offerId ? { ...o, status: 'accepted' as const, acceptedBy: actorId } : o,
  );
  const candidate: NegotiationSnapshot = {
    ...booking,
    agreedPricePaise: target.amountPaise,
  };
  const evalResult = evaluateBookingConfirmation(candidate);
  return {
    booking: { ...candidate, status: evalResult.effectiveStatus },
    offers: nextOffers,
  };
}

/**
 * Mirrors `private.accept_booking_scope`: records ONLY the acting participant's acceptance
 * for the current `requirementsVersion`. Never assumes the other participant's acceptance.
 */
export function simulateAcceptScope(
  booking: NegotiationSnapshot,
  actorId: string,
): NegotiationSnapshot {
  if (booking.status !== 'negotiating') {
    throw new Error('Booking is not awaiting confirmation');
  }
  if (actorId !== booking.customerId && actorId !== booking.writerId) {
    throw new Error('Booking not found');
  }
  const candidate: NegotiationSnapshot =
    actorId === booking.customerId
      ? { ...booking, customerAcceptedScopeVersion: booking.requirementsVersion }
      : { ...booking, writerAcceptedScopeVersion: booking.requirementsVersion };

  const evalResult = evaluateBookingConfirmation(candidate);
  return { ...candidate, status: evalResult.effectiveStatus };
}

/**
 * Mirrors `private.update_booking_requirements`:
 * - Increments `requirementsVersion`
 * - Clears both scope approvals
 * - Invalidates previously agreed price (`agreedPricePaise = null`)
 * - Supersedes all pending offers
 * - Preserves `listedPriceSnapshotPaise`
 */
export function simulateUpdateRequirements(
  booking: NegotiationSnapshot,
  offers: OfferSnapshot[],
  actorId: string,
): { booking: NegotiationSnapshot; offers: OfferSnapshot[] } {
  if (booking.status !== 'negotiating') {
    throw new Error('Requirements can only change during negotiation');
  }
  if (actorId !== booking.customerId && actorId !== booking.writerId) {
    throw new Error('Booking not found');
  }
  const nextBooking: NegotiationSnapshot = {
    ...booking,
    requirementsVersion: booking.requirementsVersion + 1,
    customerAcceptedScopeVersion: null,
    writerAcceptedScopeVersion: null,
    agreedPricePaise: null,
    status: 'negotiating',
  };
  const nextOffers = offers.map((o) =>
    o.status === 'pending' ? { ...o, status: 'superseded' as const } : o,
  );
  return { booking: nextBooking, offers: nextOffers };
}

/** Returns valid next status transitions for a participant, matching `transition_booking_status`. */
export function getAllowedStatusTransitions(
  status: DbBookingStatus,
  isCustomer: boolean,
  isWriter: boolean,
): BookingStatusLabel[] {
  const allowed: BookingStatusLabel[] = [];
  if (isWriter && (status === 'confirmed' || status === 'revision_requested')) {
    allowed.push('In progress');
  }
  if (isWriter && status === 'in_progress') {
    allowed.push('Submitted');
  }
  if (isCustomer && status === 'submitted') {
    allowed.push('Completed', 'Revision requested');
  }
  if ((isCustomer || isWriter) && (status === 'negotiating' || status === 'confirmed')) {
    allowed.push('Cancelled');
  }
  return allowed;
}

export function sanitizeStorageFilename(fileName: string): string {
  const cleaned = fileName.replace(/[^a-zA-Z0-9._-]/g, '_').replace(/_+/g, '_');
  return cleaned || 'file';
}

export function buildPortfolioStoragePath(userId: string, fileName: string, now = Date.now()): string {
  if (!userId) throw new Error('User ID is required for portfolio path');
  return `${userId}/${now}-${sanitizeStorageFilename(fileName)}`;
}

export function buildBookingAttachmentPath(
  bookingId: string,
  userId: string,
  fileName: string,
  now = Date.now(),
): string {
  if (!bookingId || !userId) throw new Error('Booking ID and User ID are required');
  return `${bookingId}/${userId}/${now}-${sanitizeStorageFilename(fileName)}`;
}

export function validatePortfolioImageFile(file: { type: string; size: number }): string | null {
  if (!(ALLOWED_PORTFOLIO_MIME_TYPES as readonly string[]).includes(file.type)) {
    return 'Choose JPEG, PNG or WebP images only.';
  }
  if (file.size <= 0 || file.size > MAX_PORTFOLIO_IMAGE_BYTES) {
    return 'Each handwriting image must be under 10 MB.';
  }
  return null;
}

export function validateBookingAttachmentFile(file: { type: string; size: number }): string | null {
  if (!(ALLOWED_BOOKING_FILE_MIME_TYPES as readonly string[]).includes(file.type)) {
    return 'Use a PDF, image (JPG/PNG/WebP), TXT, DOCX or PPTX file.';
  }
  if (file.size <= 0 || file.size > MAX_BOOKING_ATTACHMENT_BYTES) {
    return 'Booking attachments must be under 15 MB.';
  }
  return null;
}

/** Returns YYYY-MM-DD in the user's local timezone for HTML `<input type="date">` bounds. */
export function formatLocalDateInputValue(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/** Formats Error or Supabase PostgrestError objects into safe, user-friendly messages. */
export function formatMarketplaceError(err: unknown): string {
  if (!err) return 'Something went wrong. Please try again.';
  const record = typeof err === 'object' ? (err as Record<string, unknown>) : null;
  const code = typeof record?.code === 'string' ? record.code : '';
  const rawMessage =
    err instanceof Error
      ? err.message
      : typeof record?.message === 'string'
        ? record.message
        : String(err);

  if (code === '23505' && /review/i.test(rawMessage)) {
    return 'You have already submitted a review for this booking.';
  }
  if (/failed to fetch|networkerror|load failed/i.test(rawMessage)) {
    return 'Network error while contacting the server. Check your connection and try again.';
  }
  return rawMessage || 'Something went wrong. Please try again.';
}
