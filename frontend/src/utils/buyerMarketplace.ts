import {
  DeliveryPreference,
  formatPaiseToInr,
  inrToPaise,
  SearchRadiusKm,
  toKilograms,
  toQuintals,
  WeightUnit,
} from './farmerMarketplace';

export type CommodityCategory =
  | 'Vegetables'
  | 'Fruits'
  | 'Grains'
  | 'Pulses'
  | 'Spices'
  | 'Oilseeds'
  | 'Other';

export interface CatalogCommodity {
  id: string;
  name: string;
  knName: string;
  hiName: string;
  category: CommodityCategory;
  commonVarieties: string[];
}

export const COMMODITY_CATEGORIES: readonly CommodityCategory[] = [
  'Vegetables',
  'Fruits',
  'Grains',
  'Pulses',
  'Spices',
  'Oilseeds',
  'Other',
];

export const COMMODITY_CATALOG: readonly CatalogCommodity[] = [
  { id: 'tomato', name: 'Tomato', knName: 'ಟೊಮೆಟೊ', hiName: 'टमाटर', category: 'Vegetables', commonVarieties: ['Hybrid', 'Nati'] },
  { id: 'onion', name: 'Onion', knName: 'ಈರುಳ್ಳಿ', hiName: 'प्याज', category: 'Vegetables', commonVarieties: ['Nasik Red', 'Pune Fursungi'] },
  { id: 'potato', name: 'Potato', knName: 'ಆಲೂಗಡ್ಡೆ', hiName: 'आलू', category: 'Vegetables', commonVarieties: ['Jyoti', 'Kufri'] },
  { id: 'brinjal', name: 'Brinjal', knName: 'ಬದನೆಕಾಯಿ', hiName: 'बैंगन', category: 'Vegetables', commonVarieties: ['Purple Round', 'Green Long'] },
  { id: 'cabbage', name: 'Cabbage', knName: 'ಎಲೆಕೋಸು', hiName: 'पत्ता गोभी', category: 'Vegetables', commonVarieties: ['Green'] },
  { id: 'banana', name: 'Banana', knName: 'ಬಾಳೆಹಣ್ಣು', hiName: 'केला', category: 'Fruits', commonVarieties: ['Yelakki', 'G9'] },
  { id: 'pomegranate', name: 'Pomegranate', knName: 'ದಾಳಿಂಬೆ', hiName: 'अनार', category: 'Fruits', commonVarieties: ['Bhagwa'] },
  { id: 'maize', name: 'Maize', knName: 'ಮೆಕ್ಕೆಜೋಳ', hiName: 'मक्का', category: 'Grains', commonVarieties: ['Yellow Dent'] },
  { id: 'paddy', name: 'Paddy', knName: 'ಭತ್ತ', hiName: 'धान', category: 'Grains', commonVarieties: ['Sona Masuri'] },
  { id: 'wheat', name: 'Wheat', knName: 'ಗೋಧಿ', hiName: 'गेहूं', category: 'Grains', commonVarieties: ['Sharbati'] },
  { id: 'green-gram', name: 'Green Gram', knName: 'ಹೆಸರುಕಾಳು', hiName: 'मूंग', category: 'Pulses', commonVarieties: ['Local FAQ'] },
  { id: 'bengal-gram', name: 'Bengal Gram', knName: 'ಕಡಲೆಕಾಳು', hiName: 'चना', category: 'Pulses', commonVarieties: ['Desi'] },
  { id: 'chilli', name: 'Chilli', knName: 'ಮೆಣಸಿನಕಾಯಿ', hiName: 'मिर्च', category: 'Spices', commonVarieties: ['Byadgi', 'Guntur'] },
  { id: 'turmeric', name: 'Turmeric', knName: 'ಅರಿಶಿನ', hiName: 'हल्दी', category: 'Spices', commonVarieties: ['Salem', 'Erode'] },
  { id: 'garlic', name: 'Garlic', knName: 'ಬೆಳ್ಳುಳ್ಳಿ', hiName: 'लहसुन', category: 'Spices', commonVarieties: ['Desi'] },
  { id: 'groundnut', name: 'Groundnut', knName: 'ಶೇಂಗಾ', hiName: 'मूंगफली', category: 'Oilseeds', commonVarieties: ['TMV-2'] },
  { id: 'coconut', name: 'Coconut', knName: 'ತೆಂಗಿನಕಾಯಿ', hiName: 'नारियल', category: 'Other', commonVarieties: ['Tiptur Tall'] },
  { id: 'arecanut', name: 'Arecanut', knName: 'ಅಡಿಕೆ', hiName: 'सुपारी', category: 'Other', commonVarieties: ['Rashi', 'Chali'] },
];

export interface BuyRequestDraft {
  commodity: string;
  variety: string;
  requiredQuantity: number | '';
  unit: WeightUnit;
  preferredPricePerKg: number | '';
  maxTotalBudgetInr: number | '';
  qualityGrade: string;
  requiredDate: string;
  purchaseLocation: string;
  deliveryPreference: DeliveryPreference;
  radiusKm: SearchRadiusKm;
  expiresAt: string;
  allowPartialFulfillment: boolean;
  notes: string;
}

export interface FarmerOfferInput {
  offerId: string;
  farmerLabel: string;
  offeredProduct: string;
  offeredPricePerKgInr: number;
  availableQuantityKg: number;
  requestedQuantityKg: number;
  buyerPaidTransportInr: number | null | undefined;
  handlingChargesInr: number | null | undefined;
  distanceKm: number | null;
  expiresAt: string;
  status: 'pending' | 'accepted' | 'rejected' | 'expired';
}

export interface RankedFarmerOffer extends FarmerOfferInput {
  purchasedQuantityKg: number;
  fulfillmentStatus: 'complete' | 'partial';
  productCostPaise: number;
  transportCostPaise: number | null;
  handlingCostPaise: number | null;
  totalPurchaseCostPaise: number | null;
  hasUnknownCosts: boolean;
  rank: number;
  isLowestTotalCost: boolean;
}

export interface BudgetCalculationResult {
  maxAffordableKg: number;
  maxAffordableQuintals: number;
  requestedKg: number;
  estimatedProductPaise: number;
  transportPaise: number;
  additionalPaise: number;
  totalEstimatedPaise: number;
  availableBudgetPaise: number;
  remainingBudgetPaise: number;
  exceedsBudget: boolean;
}

export function searchCatalogCommodities(
  query: string,
  category: CommodityCategory | 'All' = 'All'
): CatalogCommodity[] {
  const q = query.trim().toLowerCase();
  return COMMODITY_CATALOG.filter((item) => {
    if (category !== 'All' && item.category !== category) return false;
    if (!q) return true;
    const hay = [
      item.name,
      item.knName,
      item.hiName,
      item.category,
      ...item.commonVarieties,
    ]
      .join(' ')
      .toLowerCase();
    return hay.includes(q);
  });
}

export function validateBuyRequestForm(
  form: BuyRequestDraft
): Partial<Record<keyof BuyRequestDraft, string>> {
  const errors: Partial<Record<keyof BuyRequestDraft, string>> = {};
  if (!form.commodity.trim()) {
    errors.commodity = 'Please select a commodity.';
  }
  const qty = Number(form.requiredQuantity);
  if (!Number.isFinite(qty) || qty <= 0) {
    errors.requiredQuantity = 'Enter a valid required quantity greater than 0.';
  }
  const price = Number(form.preferredPricePerKg);
  if (!Number.isFinite(price) || price <= 0) {
    errors.preferredPricePerKg = 'Enter a positive preferred price per kg.';
  }
  if (form.maxTotalBudgetInr !== '') {
    const budget = Number(form.maxTotalBudgetInr);
    if (!Number.isFinite(budget) || budget <= 0) {
      errors.maxTotalBudgetInr = 'Maximum budget must be a positive amount.';
    }
  }
  if (!form.purchaseLocation.trim()) {
    errors.purchaseLocation = 'Enter your district, town, or delivery area.';
  }
  if (![5, 10, 25, 50].includes(form.radiusKm)) {
    errors.radiusKm = 'Select a valid search radius (5, 10, 25, or 50 km).';
  }
  return errors;
}

export function calculatePurchaseBudget(params: {
  availableBudgetInr: number;
  pricePerKgInr: number;
  transportInr: number;
  additionalInr: number;
  requestedQty?: number;
  unit?: WeightUnit;
}): BudgetCalculationResult {
  const budgetPaise = Math.max(0, inrToPaise(params.availableBudgetInr));
  const pricePaise = Math.max(0, inrToPaise(params.pricePerKgInr));
  const transportPaise = Math.max(0, inrToPaise(params.transportInr));
  const additionalPaise = Math.max(0, inrToPaise(params.additionalInr));

  const spendableForProductPaise = Math.max(0, budgetPaise - transportPaise - additionalPaise);
  const maxAffordableKg = pricePaise > 0 ? Math.floor((spendableForProductPaise / pricePaise) * 100) / 100 : 0;
  const maxAffordableQuintals = Math.round((maxAffordableKg / 100) * 100) / 100;

  const requestedKg = toKilograms(params.requestedQty ?? 0, params.unit ?? 'kg');
  const estimatedProductPaise = Math.round(pricePaise * requestedKg);
  const totalEstimatedPaise = estimatedProductPaise + transportPaise + additionalPaise;
  const remainingBudgetPaise = budgetPaise - totalEstimatedPaise;

  return {
    maxAffordableKg,
    maxAffordableQuintals,
    requestedKg,
    estimatedProductPaise,
    transportPaise,
    additionalPaise,
    totalEstimatedPaise,
    availableBudgetPaise: budgetPaise,
    remainingBudgetPaise,
    exceedsBudget: budgetPaise > 0 && remainingBudgetPaise < 0,
  };
}

/**
 * Evaluates and ranks farmer offers for Buyers by minimizing Total Purchase Cost:
 * Total purchase cost = (Offered unit price * Purchased quantity) + Buyer-paid transport + Applicable handling.
 * Complete fulfillment + complete cost offers rank ahead of partial or incomplete-cost offers.
 * Unknown costs (null/undefined) are NEVER silently treated as zero.
 */
export function evaluateAndRankFarmerOffers(
  offers: FarmerOfferInput[]
): RankedFarmerOffer[] {
  const evaluated: RankedFarmerOffer[] = offers.map((offer) => {
    const safePrice = Math.max(0, offer.offeredPricePerKgInr);
    const safeAvail = Math.max(0, offer.availableQuantityKg);
    const safeReq = Math.max(0, offer.requestedQuantityKg);
    const purchasedQuantityKg = Math.min(safeAvail, safeReq);
    const fulfillmentStatus: 'complete' | 'partial' =
      safeAvail >= safeReq && safeReq > 0 ? 'complete' : 'partial';

    const productCostPaise = Math.round(inrToPaise(safePrice) * purchasedQuantityKg);
    const hasTransport =
      offer.buyerPaidTransportInr !== null &&
      offer.buyerPaidTransportInr !== undefined &&
      Number.isFinite(offer.buyerPaidTransportInr) &&
      offer.buyerPaidTransportInr >= 0;
    const hasHandling =
      offer.handlingChargesInr !== null &&
      offer.handlingChargesInr !== undefined &&
      Number.isFinite(offer.handlingChargesInr) &&
      offer.handlingChargesInr >= 0;

    const transportCostPaise = hasTransport ? inrToPaise(offer.buyerPaidTransportInr as number) : null;
    const handlingCostPaise = hasHandling ? inrToPaise(offer.handlingChargesInr as number) : null;
    const hasUnknownCosts = transportCostPaise === null || handlingCostPaise === null;

    const totalPurchaseCostPaise = hasUnknownCosts
      ? null
      : productCostPaise + transportCostPaise + handlingCostPaise;

    return {
      ...offer,
      purchasedQuantityKg,
      fulfillmentStatus,
      productCostPaise,
      transportCostPaise,
      handlingCostPaise,
      totalPurchaseCostPaise,
      hasUnknownCosts,
      rank: 0,
      isLowestTotalCost: false,
    };
  });

  evaluated.sort((a, b) => {
    // 1. Complete fulfillment + known costs first
    const aCompleteKnown = a.fulfillmentStatus === 'complete' && a.totalPurchaseCostPaise !== null;
    const bCompleteKnown = b.fulfillmentStatus === 'complete' && b.totalPurchaseCostPaise !== null;
    if (aCompleteKnown !== bCompleteKnown) return aCompleteKnown ? -1 : 1;

    // 2. Known total cost before unknown cost
    if (a.totalPurchaseCostPaise !== null && b.totalPurchaseCostPaise !== null) {
      return a.totalPurchaseCostPaise - b.totalPurchaseCostPaise;
    }
    if (a.totalPurchaseCostPaise !== null) return -1;
    if (b.totalPurchaseCostPaise !== null) return 1;

    // 3. Fallback by product cost ascending
    return a.productCostPaise - b.productCostPaise;
  });

  const bestComplete = evaluated.find(
    (o) => o.fulfillmentStatus === 'complete' && o.totalPurchaseCostPaise !== null
  ) ?? evaluated.find((o) => o.totalPurchaseCostPaise !== null);

  return evaluated.map((item, idx) => ({
    ...item,
    rank: idx + 1,
    isLowestTotalCost: bestComplete !== undefined && item.offerId === bestComplete.offerId,
  }));
}

export { formatPaiseToInr, toKilograms, toQuintals };
