# AgriPulse AI 2.0 — Production Readiness Checklist

## Local Development Readiness: **READY**
- [x] Unified FastAPI backend (`backend/main.py`) on port `8000`
- [x] Frontend TypeScript (`tsc --noEmit`) & Vite production build (`npm run build`) passing
- [x] Full backend test suite (`58 passed, 25 subtests passed`, `0` warnings)
- [x] Multi-user Playwright E2E verified (`0` page errors)
- [x] Code-split production bundle (`dist/index.html` = `1.13 kB`, initial landing transfer `324.9 kB`)

## Production Deployment Checklist (Required Before Live Hosting)
- [ ] Configure `backend/.env` / hosting secrets: `GEMINI_API_KEY`, `DATA_GOV_API_KEY`, `ALLOWED_ORIGINS`, `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`.
- [ ] Provision initial administrator via `python backend/provision_admin.py` using environment credentials (never hardcode defaults).
- [ ] Attach a **persistent disk/volume** on Render (or migrate SQLite to managed PostgreSQL + object storage for `marketplace_images`) so user accounts, deals, and photos survive container restarts.
- [ ] Configure `VITE_WS_URL` (`wss://<backend-host>/api/notifications/ws`) because `frontend/vercel.json` HTTP rewrites do not proxy WebSocket upgrades.
- [ ] If frontend and backend use different domains without a shared reverse proxy, update session cookies to `SameSite=None; Secure` over HTTPS and restrict `ALLOWED_ORIGINS` strictly.
- [ ] Run manual hardware tests for physical microphone STT, speaker TTS, and closed-tab Web Push notifications after VAPID setup.
