# AgriPulse AI 2.0 — Final Feature Verification Matrix

| Feature Area | Status | Evidence / Notes |
| --- | --- | --- |
| Landing Page, Hero & EN/KN/HI i18n | **Implemented and verified** | Playwright Phase 12 (`hero_ok: true`, `320/390/1366` zero overflow) |
| Farmer & Buyer Auth, Onboarding & Role Switch | **Implemented and verified** | Pytest Phases 1–3 & Playwright Phase 12 |
| Account Recovery (One-Time Code) | **Implemented and verified** | Pytest `test_auth_system.py` |
| Farmer Product Listings & EXIF-Stripped Photos | **Implemented and verified** | Pytest Phase 4 & Playwright Phase 12 |
| Buy & Sell Requests + Stock Allocation | **Implemented and verified** | Pytest Phase 4 & Playwright Phase 12 |
| Location-Based Smart Matching (`5–50 km`) | **Implemented and verified** | Pytest Phase 5 & Playwright Phase 12 |
| Real-Time WebSocket Notifications | **Implemented and verified** | Pytest Phase 6 (`ws/notifications` authenticated) |
| Background Closed-Tab Web Push | **Implemented but unverified** | Requires production VAPID keys & browser push service |
| Competitive Offers & Net-Proceeds / Total-Cost Ranking | **Implemented and verified** | Pytest Phase 7 & Playwright Phase 12 |
| Private Chat & Two-Way Counteroffers | **Implemented and verified** | Pytest Phase 8 |
| Bilateral Deal Confirmation, Fulfillment & Ledger | **Implemented and verified** | Pytest Phase 9 |
| Role-Aware Marketplace AI Assistant & Drafting | **Implemented and verified** | Pytest Phase 10, `test_hackathon_intelligence.py`, Playwright Phase 12 |
| Voice Assistant (Mic STT / Speaker TTS) | **Implemented but partially verified** | Software/UI verified; physical mic & speaker hardware unverified |
| Admin RBAC, Verification, Moderation & Audit Logs | **Implemented and verified** | Pytest Phase 11 & Playwright Phases 11–12 (`403` for non-admins) |
| AGMARKNET Live/Cached Mandi Prices & ML Forecasts | **Implemented and verified** | Pytest suite + SQLite cache (`live_mandi_history.db`); historical 2023–2024 ML labels preserved |
| Online Payment / Escrow Settlement | **Outside current scope** | Explicitly labeled `unverified_off_platform` |
