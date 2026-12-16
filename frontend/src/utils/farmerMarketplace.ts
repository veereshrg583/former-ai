export type WeightUnit = 'kg' | 'quintal' | 'tonne';
export type DeliveryPreference = 'pickup' | 'delivery' | 'either';
export type SearchRadiusKm = 5 | 10 | 25 | 50;

export interface SellRequestDraft {
  commodity: string;
  productName: string;
  variety: string;
  quantity: number | '';
  unit: WeightUnit;
  expectedPricePerKg: number | '';
  minAcceptablePricePerKg: number | '';
  qualityGrade: string;
  harvestDate: string;
  availableQuantity: number | '';
  photoNames: string[];
  pickupLocation: string;
  deliveryPreference: DeliveryPreference;
  radiusKm: SearchRadiusKm;
  expiresAt: string;
}

export interface FarmerProductDraft {
  id: string;
  commodity: string;
  productName: string;
  variety: string;
  quantity: number;
  unit: WeightUnit;
  expectedPricePerKg: number;
  harvestDate: string;
  status: 'draft_local';
  photoName?: string;
}

export interface IncomingBuyRequestCardData {
  requestId: string;
  commodity: string;
  requiredQuantityKg: number;
  buyerCategory: string;
  approxDistanceKm: number;
  expectedBudgetPerKg: number | null;
  deliveryPreference: DeliveryPreference;
  expiresAt: string;
}

export interface BuyerOfferInput {
  offerId: string;
  buyerLabel: string;
  buyerCategory: string;
  offeredPricePerKgInr: number;
  quantityKg: number;
  farmerPaidTransportInr: number | null | undefined;
  applicableHandlingInr: number | null | undefined;
  distanceKm: number | null;
  expiresAt: string;
  status: 'pending' | 'accepted' | 'rejected' | 'expired';
}

export interface RankedBuyerOffer extends BuyerOfferInput {
  grossAmountPaise: number;
  transportCostPaise: number | null;
  handlingCostPaise: number | null;
  netProceedsPaise: number | null;
  hasUnknownCosts: boolean;
  rank: number;
  isBestNetProceeds: boolean;
}

export interface FarmerDealRecord {
  dealId: string;
  commodity: string;
  quantityKg: number;
  agreedPricePerKgInr: number;
  status: 'pending_confirmation' | 'confirmed' | 'pickup_pending' | 'completed' | 'cancelled';
  updatedAt: string;
}

export function toKilograms(quantity: number, unit: WeightUnit): number {
  if (!Number.isFinite(quantity) || quantity <= 0) return 0;
  if (unit === 'quintal') return quantity * 100;
  if (unit === 'tonne') return quantity * 1000;
  return quantity;
}

export function toQuintals(quantity: number, unit: WeightUnit): number {
  return toKilograms(quantity, unit) / 100;
}

export function inrToPaise(amountInr: number): number {
  if (!Number.isFinite(amountInr)) return 0;
  return Math.round(amountInr * 100);
}

export function paiseToInr(paise: number): number {
  return paise / 100;
}

export function formatPaiseToInr(paise: number): string {
  return `₹${paiseToInr(paise).toLocaleString('en-IN', {
    minimumFractionDigits: paise % 100 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  })}`;
}

export function calculateGrossValuePaise(
  pricePerKgInr: number,
  quantity: number,
  unit: WeightUnit
): number {
  const kg = toKilograms(quantity, unit);
  if (kg <= 0 || !Number.isFinite(pricePerKgInr) || pricePerKgInr <= 0) return 0;
  return Math.round(inrToPaise(pricePerKgInr) * kg);
}

export function validateSellRequestForm(
  form: SellRequestDraft
): Partial<Record<keyof SellRequestDraft, string>> {
  const errors: Partial<Record<keyof SellRequestDraft, string>> = {};

  if (!form.commodity.trim()) {
    errors.commodity = 'Please select a commodity.';
  }
  if (!form.productName.trim()) {
    errors.productName = 'Please enter a product name.';
  }
  const qty = Number(form.quantity);
  if (!Number.isFinite(qty) || qty <= 0) {
    errors.quantity = 'Enter a positive quantity greater than 0.';
  }
  const availQty = form.availableQuantity === '' ? qty : Number(form.availableQuantity);
  if (!Number.isFinite(availQty) || availQty <= 0) {
    errors.availableQuantity = 'Available quantity must be greater than 0.';
  } else if (Number.isFinite(qty) && qty > availQty) {
    errors.quantity = 'Selling quantity cannot exceed available quantity.';
  }

  const price = Number(form.expectedPricePerKg);
  if (!Number.isFinite(price) || price <= 0) {
    errors.expectedPricePerKg = 'Enter a valid expected price per kg.';
  }

  if (form.minAcceptablePricePerKg !== '') {
    const minP = Number(form.minAcceptablePricePerKg);
    if (!Number.isFinite(minP) || minP <= 0) {
      errors.minAcceptablePricePerKg = 'Minimum acceptable price must be positive.';
    } else if (Number.isFinite(price) && minP > price) {
      errors.minAcceptablePricePerKg = 'Minimum price cannot exceed expected price per kg.';
    }
  }

  if (!form.pickupLocation.trim()) {
    errors.pickupLocation = 'Enter your approximate village, taluk, or district.';
  }

  if (![5, 10, 25, 50].includes(form.radiusKm)) {
    errors.radiusKm = 'Choose a valid search radius (5, 10, 25, or 50 km).';
  }

  return errors;
}

/**
 * Evaluates and ranks buyer offers by maximizing estimated net selling proceeds:
 * Net proceeds = (Offered price/kg * Quantity kg) - Farmer-paid transport - Applicable handling.
 * Unknown costs (null/undefined) are NEVER silently treated as zero.
 */
export function evaluateAndRankOffers(offers: BuyerOfferInput[]): RankedBuyerOffer[] {
  const evaluated: RankedBuyerOffer[] = offers.map((offer) => {
    const grossAmountPaise = Math.round(inrToPaise(offer.offeredPricePerKgInr) * offer.quantityKg);
    const hasTransport =
      offer.farmerPaidTransportInr !== null &&
      offer.farmerPaidTransportInr !== undefined &&
      Number.isFinite(offer.farmerPaidTransportInr);
    const hasHandling =
      offer.applicableHandlingInr !== null &&
      offer.applicableHandlingInr !== undefined &&
      Number.isFinite(offer.applicableHandlingInr);

    const transportCostPaise = hasTransport ? inrToPaise(offer.farmerPaidTransportInr as number) : null;
    const handlingCostPaise = hasHandling ? inrToPaise(offer.applicableHandlingInr as number) : null;
    const hasUnknownCosts = transportCostPaise === null || handlingCostPaise === null;

    const netProceedsPaise = hasUnknownCosts
      ? null
      : grossAmountPaise - transportCostPaise - handlingCostPaise;

    return {
      ...offer,
      grossAmountPaise,
      transportCostPaise,
      handlingCostPaise,
      netProceedsPaise,
      hasUnknownCosts,
      rank: 0,
      isBestNetProceeds: false,
    };
  });

  evaluated.sort((a, b) => {
    if (a.netProceedsPaise !== null && b.netProceedsPaise !== null) {
      return b.netProceedsPaise - a.netProceedsPaise;
    }
    if (a.netProceedsPaise !== null) return -1;
    if (b.netProceedsPaise !== null) return 1;
    return b.grossAmountPaise - a.grossAmountPaise;
  });

  const bestComplete = evaluated.find((o) => o.netProceedsPaise !== null);
  return evaluated.map((item, idx) => ({
    ...item,
    rank: idx + 1,
    isBestNetProceeds: bestComplete !== undefined && item.offerId === bestComplete.offerId,
  }));
}
