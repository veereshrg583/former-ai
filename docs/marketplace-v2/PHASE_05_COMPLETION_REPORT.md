# AgriPulse AI Marketplace v2 — Phase 5 Completion Report (Location-Based Smart Matching Engine)

**Branch:** `feature/marketplace-v2-phase1`  
**Pre-Migration DB Backup:** `C:\Users\veere\Downloads\AgriPulse-Backups\pre-phase5-*`  
**Local Server:** `http://localhost:5173/` (Frontend) & `http://127.0.0.1:8000` (Backend)

## 1. Executive Summary

Phase 5 implements the **Location-Based Smart Matching Engine** for AgriPulse AI, connecting registered Farmers and Buyers based on genuine marketplace requests, Haversine straight-line distance, commodity compatibility (including English, Kannada, and Hindi aliases), discovery consent, and delivery preferences. Both Farmer-to-Buyer and Buyer-to-Farmer matching persist in `agripulse_marketplace.db` and surface through a Rapido-style searching & matched-participant UI as well as the Incoming Requests pages.

## 2. Database Migrations & Models (`backend/services/marketplace_schema.py`)

- **`match_records`:** Non-destructively migrated with `request_owner_id`, `related_listing_id`, `related_opposite_request_id`, compatibility flags, `match_tier` (`active_demand`, `confirmed_listing`, `active_supply`, `preference`), `explanation_json`, safe participant display fields (`matched_display_name`, `matched_district`, `matched_location_label`, `matched_verification_status`, `matched_available_qty_kg`, `matched_price_per_kg_inr`), and unique index `(request_id, matched_user_id, matched_role)` to prevent duplicate matches.
- **`matching_preferences`:** Stores per-role `(user_id, marketplace_role)` discovery consent (`discovery_enabled`), `matching_available`, `preferred_radius_km`, `preferred_commodities_json`, `min_qty_kg`/`max_qty_kg`, `district`, `approx_area`, private `latitude`/`longitude`, `location_source`, `location_accuracy_m`, and `location_updated_at`.
- **`blocked_users`:** Supports bidirectional exclusion in matching.
- **`matching_events_outbox`:** Persistent transactional outbox (`request_matched`, `new_eligible_recipient`, `match_withdrawn`, `request_cancelled`, `request_expired`) preparing Phase 6 real-time notifications without prematurely delivering them.
- **`trade_requests.matching_status`:** Tracks `searching`, `matches_found`, `no_matches`, `withdrawn`, `expired`.

## 3. Geospatial & Matching Algorithm (`backend/services/matching_service.py`)

- **Haversine Distance:** `haversine_km(lat1, lon1, lat2, lon2)` computes straight-line distance in kilometers with strict `[-90, 90]` / `[-180, 180]` validation (`validate_coordinates`). Straight-line distance is explicitly labeled as approximate (never road distance) and never used to invent transport costs. When coordinates are missing on either side, matching falls back strictly to `district` equality with `distance_km = None`.
- **Mandatory Eligibility Filters:** Opposite role, open non-expired status, `discovery_enabled = 1` & `matching_available = 1`, no self-matching, no blocked users, commodity compatibility (EN/KN/HI aliases), radius/district match, and delivery preference compatibility.
- **Deterministic Ranking Weights (`DEFAULT_RANKING_WEIGHTS`):** Active demand/confirmed listing (`35.0`), Distance (`25.0`), Quantity (`15.0`), Price compatibility (`15.0`), Delivery (`10.0`), with human-readable explanation reasons (`reasons`).

## 4. API Endpoints (`backend/marketplace_routes.py`)

- `GET /api/marketplace/preferences/{role}` & `PUT /api/marketplace/preferences/{role}`
- `POST /api/marketplace/requests/{request_id}/match` (rate-limited, idempotent refresh)
- `GET /api/marketplace/requests/{request_id}/matches` (owner-only `403` enforced)
- `POST /api/marketplace/requests/{request_id}/expand-radius` (explicit user consent required)
- `GET /api/marketplace/incoming-matches/{role}` (active/all + show/hide ignored)
- `POST /api/marketplace/matches/{match_id}/ignore`
- `POST /api/marketplace/requests/sell` & `POST /api/marketplace/requests/buy` automatically run `run_matching_for_request(...)` on open requests.

## 5. Privacy & Security Controls

- Raw `latitude`/`longitude`, phone numbers, and exact farm/home addresses are **never** exposed in public or match responses.
- Self-matching is strictly blocked even for dual-role accounts.
- Opted-out users (`discovery_enabled = False`) are excluded from all matching.
- Match access and ignore endpoints enforce strict ownership/recipient authorization (`403`).

## 6. Files Changed / Added

- **Backend:** `backend/services/marketplace_schema.py`, `backend/services/matching_service.py`, `backend/services/marketplace_service.py`, `backend/marketplace_routes.py`, `backend/tests/test_marketplace_phase5.py`, `backend/tests/test_marketplace_phase2.py`, `backend/tests/test_marketplace_phase3.py`, `backend/tests/test_marketplace_phase4.py`.
- **Frontend:** `frontend/src/services/marketplaceService.ts`, `frontend/src/components/marketplace/LocationDiscoveryCard.tsx`, `frontend/src/components/marketplace/MatchingSearchPanel.tsx`, `frontend/src/pages/ProfileSettingsPage.tsx`, `frontend/src/pages/farmer/SellProductsPage.tsx`, `frontend/src/pages/farmer/IncomingRequestsPage.tsx`, `frontend/src/pages/buyer/BuyProductsPage.tsx`, `frontend/src/pages/buyer/BuyerIncomingRequestsPage.tsx`.

## 7. Actual Test Results

- **Backend (`pytest`):** `50 passed, 25 subtests passed` (including [test_marketplace_phase5.py](file:///c:/Users/veere/Downloads/finial%20agri/backend/tests/test_marketplace_phase5.py) covering Haversine math, coordinate validation, 6-user matching scenario, out-of-radius exclusion, opt-out exclusion, self-match prevention, radius expansion, idempotent refresh, ignore flow, cancellation withdrawal, and expiry).
- **Frontend TypeScript & Build:** `tsc --noEmit` and `vite build` passed with zero errors.
- **Multi-User Playwright E2E (`5/5 passed`, `0` console errors, `0` page errors):** Verified Profile Location & Discovery Settings, Farmer publish -> Rapido Matching Panel, Buyer Incoming Matches & Ignore flow, Buyer publish -> Rapido Matching Panel, and Farmer Auto-Matched Incoming Purchase Request, followed by restoring clean DB state.

## 8. Known Limitations & Phase 6 Prerequisites

- **Limitations:** Real-time WebSocket/push notification delivery, live bidding/offers, chat, and deal confirmation are intentionally deferred to Phases 6–9.
- **Phase 6 Prerequisites:** Consume `matching_events_outbox` (`new_eligible_recipient`, `request_matched`, `match_withdrawn`, `request_cancelled`, `request_expired`) to deliver persistent `notifications` and real-time in-app alerts.
