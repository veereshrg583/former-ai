# AgriPulse AI 2.0 — Farmer-Buyer Agricultural Marketplace Guide

AgriPulse AI 2.0 connects registered Farmers and Buyers across Karnataka with real-time matching, competitive offer ranking, private negotiation, bilateral deal confirmation, and agricultural market intelligence.

## Farmer Workflows
- **My Products (`#my-listings`):** Publish produce listings with commodity, variety, normalized weight (kg, quintal, tonne), expected price per kg, and EXIF-stripped product photos. Track available vs. reserved stock.
- **Sell Products (`#sell-produce`):** Publish selling requests with preferred search radius (5–50 km) to discover nearby eligible buyers.
- **Incoming Purchase Requests (`#buy-requests`):** Review matched buyer requests and direct listing inquiries, send offers, or open a private chat.
- **Live Offers (`#offers`):** Compare competing buyer offers ranked automatically by **Farmer Net Proceeds = Gross Product Value − Farmer-Paid Transport − Handling**. Unknown costs are explicitly flagged and never treated as ₹0.
- **My Deals (`#deals`):** Convert selected offers into pending deals, independently confirm terms, coordinate pickup or delivery, confirm handover, receive partner ratings, and download transaction summaries.

## Buyer Workflows
- **Browse Produce (`#browse-produce`):** Search genuine farmer-listed inventory by crop, variety, district, and price.
- **Buy Products (`#my-requests`):** Create household or bulk purchase requests with optional maximum budget and partial-fulfillment preferences.
- **Incoming Selling Requests (`#sell-requests`):** View matched farmer selling requests and submit competitive offers.
- **Live Offers (`#offers`):** Compare farmer offers ranked by **Lowest Total Purchase Cost = Product Cost + Buyer-Paid Transport + Handling**.
- **My Purchases (`#deals`):** Independently confirm deal terms, schedule pickup, confirm receipt, reconcile fulfilled quantities, rate farmers, and download transaction summaries.

## Private Chat & Negotiation (`#messages`)
- Authorized participants can exchange real-time text messages, share EXIF-stripped produce photos, and propose structured two-way counteroffers.
- Accepted counteroffers sync directly with `trade_offers` version history.
- Blocking and reporting controls protect marketplace safety.

## Market Intelligence & Honest Limitations
- **AGMARKNET Live / Cached Prices:** Official Karnataka mandi reports from data.gov.in include the actual reporting date and freshness status.
- **Historical Forecasts & Supply-Demand:** Based on the 2023–2024 historical dataset (or user-imported CSV datasets) and should not be interpreted as guaranteed future prices.
- **Off-Platform Payments:** AgriPulse AI does not process online payments; payment settlement is currently marked `unverified_off_platform`.
- **Transaction Summaries:** Downloadable deal summaries are informational records, not official tax invoices or verified payment receipts.
