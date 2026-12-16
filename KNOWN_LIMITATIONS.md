# AgriPulse AI 2.0 — Known Limitations

1. **Off-Platform Payment Settlement (`unverified_off_platform`):** AgriPulse AI does not process online payments, UPI, or escrow. Financial totals are transparent estimates and deal snapshots; actual payment happens off-platform between Farmer and Buyer.
2. **Physical Voice Hardware Unverified:** Browser Web Speech API (microphone STT) and Speech Synthesis (speaker TTS) controls are implemented in software, but physical microphone and speaker playback require manual hardware verification.
3. **Background Closed-Tab Web Push (`unverified_pending_vapid`):** Service worker (`frontend/public/sw-notifications.js`) and push subscription endpoints are implemented, but closed-tab push delivery requires production VAPID keys and push-service verification.
4. **Historical ML Forecasts:** Crop price forecasting models (`Naive`, `MA7`, `ARIMA`, `RandomForest`) are trained on historical 2023–2024 or user-imported CSV datasets and are explicitly labeled as historical models rather than live market guarantees.
5. **SQLite & Single-Instance WebSockets:** Current persistence uses local SQLite (`backend/data/`) and an in-memory WebSocket connection manager; horizontal multi-replica scaling requires migrating to PostgreSQL and Redis pub/sub.
6. **Split-Domain WebSockets on Vercel:** `frontend/vercel.json` rewrites `/api/*` HTTP traffic, not WebSocket upgrades; production split-domain deployments require `VITE_WS_URL` pointing directly to `wss://<backend>`.
