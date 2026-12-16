# AgriPulse AI Marketplace v2 — Phase 4 Completion Report (Persistent Listings & Buy/Sell Requests)

**Branch:** `feature/marketplace-v2-phase1`  
**Pre-Migration DB Backup:** `C:\Users\veere\Downloads\AgriPulse-Backups\pre-phase4-*`  
**Local Server:** `http://localhost:5173/` (Frontend) & `http://127.0.0.1:8000` (Backend)

## 1. Phase 4 Summary

Phase 4 transitions AgriPulse AI from UI-ready marketplace foundations to **actual persistent marketplace functionality** backed by SQLite (`agripulse_marketplace.db`). Farmers can publish produce listings with EXIF-stripped photographs, create selling requests with atomic stock reservation, and view direct buyer inquiries. Buyers can browse published farmer listings with multilingual search (English, Kannada, Hindi), open product details, submit direct listing-specific purchase inquiries, and manage persistent purchase requests.

## 2. Database Migrations & Models

Non-destructive `ALTER TABLE` migrations applied in `backend/services/marketplace_schema.py`:
- **`product_listings`:** Added `commodity_id`, `category`, `product_name`, `description`, `photos_json`, `available_qty_kg`, `reserved_qty_kg`, `original_unit`, `price_per_kg_paise`, `min_order_qty_kg`, `approximate_location`, `state`, `delivery_preference`, `expires_at`, `seller_display_name`, `seller_verification_status`, and `idempotency_key` (with unique index `(farmer_user_id, idempotency_key)`).
- **`trade_requests`:** Added `related_listing_id`, `target_farmer_user_id`, `category`, `requested_qty_kg`, `remaining_qty_kg`, `original_unit`, `expected_price_per_kg_paise`, `min_acceptable_price_per_kg_paise`, `max_budget_paise`, `quality_grade`, `allow_partial_fulfillment`, `required_date`, and `idempotency_key` (with unique index `(creator_user_id, idempotency_key)`).
- **`marketplace_images`:** Stores uploaded image ownership (`image_id`, `owner_user_id`, `filename`, `content_type`, `size_bytes`, `width`, `height`, `created_at`).

## 3. API Endpoints Implemented (`backend/marketplace_routes.py`)

- **Images:** `POST /api/marketplace/images`, `GET /api/marketplace/images/{filename}`, `DELETE /api/marketplace/images/{filename}`
- **Listings:** `POST /api/marketplace/listings`, `GET /api/marketplace/listings/mine`, `GET /api/marketplace/listings`, `GET /api/marketplace/listings/{listing_id}`, `PATCH /api/marketplace/listings/{listing_id}`
- **Requests & Inquiries:** `POST /api/marketplace/requests/sell`, `POST /api/marketplace/requests/buy`, `POST /api/marketplace/inquiries`, `GET /api/marketplace/requests/mine`, `GET /api/marketplace/farmer/inquiries`, `POST /api/marketplace/requests/{request_id}/cancel`
- **Real Summary Stats:** `GET /api/marketplace/farmer/summary` and `GET /api/marketplace/buyer/summary` now return real SQLite counts (`available_products`, `available_qty_kg`, `active_sell_requests`, `active_purchase_requests`, `direct_inquiries`).

## 4. Stock Allocation, Expiry, Security & Privacy

- **Atomic Stock Allocation:** Creating an `open` SELL request linked to `related_listing_id` reserves `requested_qty_kg` in `product_listings.reserved_qty_kg` inside a `BEGIN IMMEDIATE` transaction, preventing overselling or double-allocation. Cancelling or expiring the request releases `reserved_qty_kg` atomically.
- **Server-Side Expiry:** `expire_stale_marketplace_records()` automatically transitions past-due listings/requests to `status = 'expired'` without deleting historical records.
- **Image Sanitization:** Pillow decodes, validates (`JPEG`/`PNG`/`WEBP`, max 5 MB), resizes (max 1280px), and re-saves images using UUID filenames — stripping all EXIF/GPS metadata and blocking path traversal. Note: local filesystem storage (`backend/data/uploads/marketplace`) is used for development; production deployment should use object storage (e.g., S3/GCS).
- **Privacy & Isolation:** Public listing endpoints strip `farmer_user_id`, phone numbers, and exact coordinates; ownership checks (`403`) enforce that only owners can edit/archive listings, cancel requests, or delete images. Write endpoints apply per-user rate limiting (40 writes/min) and idempotency keys.

## 5. Files Changed / Added

- **Backend:** `backend/services/marketplace_schema.py`, `backend/services/marketplace_service.py`, `backend/marketplace_routes.py`, `backend/main.py`, `backend/tests/test_marketplace_phase4.py`, `backend/tests/test_marketplace_phase2.py`, `backend/tests/test_marketplace_phase3.py`.
- **Frontend:** `frontend/src/services/marketplaceService.ts`, `frontend/src/pages/farmer/MyProductsPage.tsx`, `frontend/src/pages/farmer/SellProductsPage.tsx`, `frontend/src/pages/farmer/IncomingRequestsPage.tsx`, `frontend/src/pages/buyer/BrowseProductsPage.tsx`, `frontend/src/pages/buyer/BuyProductsPage.tsx`, `frontend/src/App.tsx`.

## 6. Actual Test Results

- **Backend (`pytest`):** `48 passed, 25 subtests passed` (including `test_full_phase4_listing_inquiry_request_stock_and_security` covering image validation, EXIF-stripped PNG upload, listing CRUD, idempotency, cross-user `403`, Kannada search `ಟೊಮೆಟೊ`, min-order `422`, overselling `422`, direct inquiry visibility, cancellation stock release, and auto-expiry).
- **Frontend TypeScript & Build:** `tsc --noEmit` and `vite build` passed with zero errors.
- **Multi-User Playwright E2E (`7/7 passed`, `0` console errors, `0` page errors):** Verified Farmer A + Buyer A in separate browser sessions: publishing a persistent Tomato listing, Buyer A discovering it, submitting a direct purchase inquiry, Farmer A viewing it in `Incoming Requests`, Farmer A creating a selling request, and real dashboard KPIs (`sell=1, prod=1`), followed by restoring clean DB state.

## 7. Known Limitations & Phase 5 Prerequisites

- **Awaiting Later Phases:** Automatic radius-based Farmer–Buyer matching (Phase 5), real-time notification broadcasting (Phase 6), live bidding/offers (Phase 7), chat messaging (Phase 8), and deal confirmation (Phase 9).
- **Phase 5 Prerequisites:** Implement `match_records` geographic/district matching engine connecting `open` SELL and BUY `trade_requests` within requested search radii.
