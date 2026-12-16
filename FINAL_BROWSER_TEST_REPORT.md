# AgriPulse AI 2.0 — Final Browser Test Report

## 1. Phase 12 Multi-User Playwright E2E (`http://localhost:5173` + FastAPI `:8000`)

- **Total Checks:** `5/5` passed, **0 page errors**
  1. `landing_hero_and_responsive_320_390_1366`: Passed (`hero_ok: true`, zero horizontal overflow at `320x640`, `390x844`, and `1366x768`)
  2. `farmer_listing_and_sell_request`: Passed (Farmer registration, onboarding, `POST /api/marketplace/listings`, `POST /api/marketplace/requests/sell`)
  3. `buyer_browse_offer_and_ai`: Passed (Buyer registration, onboarding, `#browse-produce`, `POST /api/marketplace/offers`, `POST /api/ai/chat/stream`)
  4. `farmer_offer_selection_ui`: Passed (`#offers`, `POST /api/marketplace/offers/{offer_id}/select`)
  5. `admin_rbac_and_console`: Passed (ordinary user rejected with HTTP `403`, CLI-provisioned Admin logged in and loaded `#admin-console`)

## 2. Local Production Build Preview (`vite preview --port 4173`)

- **URL:** `http://127.0.0.1:4173/`
- **Load Time (`networkidle`):** `1,262.1 ms`
- **Total Initial Transfer:** `324.9 kB` across `18` requests
- **Hero Image Loaded (`hero_ok`):** `true`
- **Page Errors:** `0`

## 3. Prior Phase 11 Admin & Verification Playwright (`6/6` passed, `0` page errors)

- Verified Farmer adult-confirmed verification request submission on `#profile`, Admin approval in `#admin-console`, user suspension + immediate session revocation, Audit & Health tab, and `390x844` mobile responsiveness.
