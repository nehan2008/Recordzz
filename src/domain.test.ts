import { describe, expect, it } from 'vitest';
import {
  bookingStatusFromDb,
  bookingStatusToDb,
  buildBookingAttachmentPath,
  buildPortfolioStoragePath,
  canAcceptOffer,
  computeListedTotal,
  computeListedTotalPaise,
  DEFAULT_SERVICE_CATEGORIES,
  evaluateBookingConfirmation,
  formatLocalDateInputValue,
  formatMarketplaceError,
  formatRupeesFromPaise,
  getAllowedStatusTransitions,
  paiseToRupees,
  pricingModelFromDb,
  pricingModelToDb,
  rupeesToPaise,
  simulateAcceptOffer,
  simulateAcceptScope,
  simulateUpdateRequirements,
  validateBookingAttachmentFile,
  validatePortfolioImageFile,
  type NegotiationSnapshot,
  type OfferSnapshot,
} from './domain';

describe('computeListedTotal and paise price conversions', () => {
  it('multiplies a per-page rate by page count', () => {
    expect(computeListedTotal(80, 12, 'Per page')).toBe(960);
    expect(computeListedTotalPaise(8000, 12, 'per_page')).toBe(96000);
  });

  it('multiplies a per-experiment rate', () => {
    expect(computeListedTotal(150, 4, 'Per experiment')).toBe(600);
    expect(computeListedTotalPaise(15000, 4, 'per_experiment')).toBe(60000);
  });

  it('treats per-record and custom-quotation rates as starting totals', () => {
    expect(computeListedTotal(700, 8, 'Per record')).toBe(700);
    expect(computeListedTotal(1200, 3, 'Custom quotation')).toBe(1200);
    expect(computeListedTotalPaise(70000, 8, 'per_record')).toBe(70000);
    expect(computeListedTotalPaise(120000, 3, 'custom_quote')).toBe(120000);
  });

  it('rejects zero, negative and out-of-range totals', () => {
    expect(() => computeListedTotal(0, 1, 'Per page')).toThrow();
    expect(() => computeListedTotal(2, 0, 'Per page')).toThrow();
    expect(() => computeListedTotal(2_000_000, 6, 'Per page')).toThrow();
    expect(() => computeListedTotalPaise(50_000_000, 3, 'per_page')).toThrow();
  });

  it('converts whole rupees to integer paise and back', () => {
    expect(rupeesToPaise(1)).toBe(100);
    expect(rupeesToPaise(850)).toBe(85000);
    expect(paiseToRupees(85000)).toBe(850);
    expect(formatRupeesFromPaise(85000)).toBe('850');
    expect(() => rupeesToPaise(0)).toThrow();
    expect(() => rupeesToPaise(-10)).toThrow();
    expect(() => rupeesToPaise(12.5)).toThrow();
    expect(() => rupeesToPaise(1_000_001)).toThrow();
  });

  it('maps pricing models and booking statuses cleanly between UI and database', () => {
    expect(pricingModelToDb('Custom quotation')).toBe('custom_quote');
    expect(pricingModelFromDb('custom_quote')).toBe('Custom quotation');
    expect(bookingStatusToDb('Revision requested')).toBe('revision_requested');
    expect(bookingStatusFromDb('in_progress')).toBe('In progress');
  });
});

describe('product category restrictions', () => {
  it('excludes the misleading Assignments category', () => {
    const lower = DEFAULT_SERVICE_CATEGORIES.map((c) => c.toLowerCase());
    expect(lower).not.toContain('assignments');
    expect(DEFAULT_SERVICE_CATEGORIES).toContain('Physics practical records');
    expect(DEFAULT_SERVICE_CATEGORIES).toContain('Notes & fair copy');
  });
});

describe('offer acceptance and two-party scope confirmation rules', () => {
  const baseBooking: NegotiationSnapshot = {
    status: 'negotiating',
    customerId: 'customer-1',
    writerId: 'writer-1',
    listedPriceSnapshotPaise: 70000,
    agreedPricePaise: null,
    requirementsVersion: 1,
    customerAcceptedScopeVersion: null,
    writerAcceptedScopeVersion: null,
  };

  const baseOffer: OfferSnapshot = {
    id: 'offer-1',
    proposedBy: 'writer-1',
    amountPaise: 80000,
    requirementsVersion: 1,
    status: 'pending',
    acceptedBy: null,
  };

  it('allows only the counterparty to accept a pending offer on the current requirements version', () => {
    expect(canAcceptOffer(baseOffer, baseBooking, 'customer-1')).toBe(true);
    expect(canAcceptOffer(baseOffer, baseBooking, 'writer-1')).toBe(false);
    expect(canAcceptOffer(baseOffer, baseBooking, 'stranger')).toBe(false);
    expect(
      canAcceptOffer({ ...baseOffer, status: 'superseded' }, baseBooking, 'customer-1'),
    ).toBe(false);
    expect(
      canAcceptOffer(
        baseOffer,
        { ...baseBooking, requirementsVersion: 2 },
        'customer-1',
      ),
    ).toBe(false);
  });

  it('does NOT confirm a booking merely because a price offer is accepted', () => {
    const result = simulateAcceptOffer(baseBooking, [baseOffer], 'offer-1', 'customer-1');
    expect(result.booking.agreedPricePaise).toBe(80000);
    expect(result.booking.listedPriceSnapshotPaise).toBe(70000); // listed snapshot untouched
    expect(result.booking.status).toBe('negotiating');
    expect(evaluateBookingConfirmation(result.booking).isReadyToConfirm).toBe(false);
  });

  it('keeps booking Negotiating when only one participant has accepted the current requirements version', () => {
    const afterPrice = simulateAcceptOffer(baseBooking, [baseOffer], 'offer-1', 'customer-1');
    const afterCustomerScope = simulateAcceptScope(afterPrice.booking, 'customer-1');
    expect(afterCustomerScope.customerAcceptedScopeVersion).toBe(1);
    expect(afterCustomerScope.writerAcceptedScopeVersion).toBeNull();
    expect(afterCustomerScope.status).toBe('negotiating');
  });

  it('confirms the booking ONLY when price is agreed AND both customer and writer accept the same current requirements version', () => {
    const afterPrice = simulateAcceptOffer(baseBooking, [baseOffer], 'offer-1', 'customer-1');
    const afterCustomerScope = simulateAcceptScope(afterPrice.booking, 'customer-1');
    const afterWriterScope = simulateAcceptScope(afterCustomerScope, 'writer-1');
    expect(afterWriterScope.status).toBe('confirmed');
    expect(afterWriterScope.agreedPricePaise).toBe(80000);
    expect(afterWriterScope.listedPriceSnapshotPaise).toBe(70000);
  });

  it('also confirms when both parties accept scope first and then the counterparty accepts the offer', () => {
    const scope1 = simulateAcceptScope(baseBooking, 'customer-1');
    const scope2 = simulateAcceptScope(scope1, 'writer-1');
    expect(scope2.status).toBe('negotiating'); // still no agreed price
    const confirmed = simulateAcceptOffer(scope2, [baseOffer], 'offer-1', 'customer-1');
    expect(confirmed.booking.status).toBe('confirmed');
  });

  it('increments requirements version, clears scope approvals, invalidates agreed price and supersedes pending offers when requirements change', () => {
    const afterPrice = simulateAcceptOffer(baseBooking, [baseOffer], 'offer-1', 'customer-1');
    const partialScope = simulateAcceptScope(afterPrice.booking, 'customer-1');
    const newPendingOffer: OfferSnapshot = {
      id: 'offer-2',
      proposedBy: 'customer-1',
      amountPaise: 75000,
      requirementsVersion: 1,
      status: 'pending',
      acceptedBy: null,
    };

    const updated = simulateUpdateRequirements(
      partialScope,
      [...afterPrice.offers, newPendingOffer],
      'writer-1',
    );

    expect(updated.booking.requirementsVersion).toBe(2);
    expect(updated.booking.customerAcceptedScopeVersion).toBeNull();
    expect(updated.booking.writerAcceptedScopeVersion).toBeNull();
    expect(updated.booking.agreedPricePaise).toBeNull();
    expect(updated.booking.listedPriceSnapshotPaise).toBe(70000);
    expect(updated.booking.status).toBe('negotiating');
    expect(updated.offers.find((o) => o.id === 'offer-2')?.status).toBe('superseded');
  });
});

describe('workflow transitions and storage rules', () => {
  it('enforces participant-specific booking transitions', () => {
    expect(getAllowedStatusTransitions('confirmed', false, true)).toEqual([
      'In progress',
      'Cancelled',
    ]);
    expect(getAllowedStatusTransitions('confirmed', true, false)).toEqual(['Cancelled']);
    expect(getAllowedStatusTransitions('in_progress', false, true)).toEqual(['Submitted']);
    expect(getAllowedStatusTransitions('submitted', true, false)).toEqual([
      'Completed',
      'Revision requested',
    ]);
    expect(getAllowedStatusTransitions('revision_requested', false, true)).toEqual([
      'In progress',
    ]);
  });

  it('builds storage paths matching RLS folder conventions and validates files', () => {
    expect(buildPortfolioStoragePath('user-abc', 'My Sample 1.jpg', 1000)).toBe(
      'user-abc/1000-My_Sample_1.jpg',
    );
    expect(buildBookingAttachmentPath('booking-123', 'user-abc', 'lab notes.pdf', 2000)).toBe(
      'booking-123/user-abc/2000-lab_notes.pdf',
    );
    expect(validatePortfolioImageFile({ type: 'image/png', size: 1024 })).toBeNull();
    expect(validatePortfolioImageFile({ type: 'application/pdf', size: 1024 })).not.toBeNull();
    expect(validateBookingAttachmentFile({ type: 'application/pdf', size: 2048 })).toBeNull();
    expect(
      validateBookingAttachmentFile({ type: 'application/pdf', size: 20 * 1024 * 1024 }),
    ).not.toBeNull();
  });

  it('formats local calendar dates without UTC day-shift bugs and normalizes errors', () => {
    const localMidnight = new Date(2026, 11, 16, 0, 15, 0); // Dec 16, 2026 00:15 local
    expect(formatLocalDateInputValue(localMidnight)).toBe('2026-12-16');

    expect(
      formatMarketplaceError({
        code: '23505',
        message: 'duplicate key value violates unique constraint "reviews_booking_id_reviewer_id_key"',
      }),
    ).toBe('You have already submitted a review for this booking.');

    expect(formatMarketplaceError(new TypeError('Failed to fetch'))).toContain('Network error');
    expect(formatMarketplaceError({ message: 'Offer is no longer available' })).toBe(
      'Offer is no longer available',
    );
  });
});
