# AgriPulse AI 2.0 — Security Audit Report

## 1. Implemented Security Controls (Verified Locally)

- **Password Storage & Sessions:** Salted password hashing, `HttpOnly` session cookies (`samesite="lax"`), session expiration, and immediate `revoke_user_sessions` on account suspension.
- **Role-Based & Object-Level Authorization:**
  - Public registration (`POST /api/auth/register`) blocks self-assignment of admin roles.
  - Admin endpoints (`/api/admin/*`) enforce `admin_role` (`admin`, `moderator`, `dispute_reviewer`); ordinary users receive HTTP `403` (verified in Playwright & pytest).
  - Unmatched users attempting to submit offers receive HTTP `403` (`Only matched eligible participants can submit offers on this request.`).
  - Private conversations, listings, requests, and deals enforce participant/owner checks.
- **HTTP Security Headers (`backend/main.py`):** `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy: camera=(), microphone=(self), geolocation=(self)`.
- **File Upload Hygiene:** Marketplace product & chat image uploads strip EXIF metadata and store files under `backend/data/marketplace_images/`.
- **AI Isolation:** Role-aware AI assistant reads only authorized SQLite records for the active user/role and cannot autonomously submit requests, send offers, reserve stock, or confirm deals.
- **Auditability:** Administrative actions write to append-only `admin_audit_logs`.

## 2. Remaining Security Risks & Production Requirements

1. **Cross-Origin WebSocket / Cookie Behavior in Split Hosting:** `frontend/vercel.json` proxies `/api/:path*` over HTTPS, but WebSockets (`/api/notifications/ws`) do not traverse Vercel HTTP rewrites. Direct `wss://` connections to Render require either `SameSite=None; Secure` cookies with strict `ALLOWED_ORIGINS` or short-lived WS auth tickets.
2. **Production Secrets:** Real `GEMINI_API_KEY`, `DATA_GOV_API_KEY`, `AGRIPULSE_ADMIN_PASSWORD`, and `VAPID_PRIVATE_KEY` must be configured only in hosting environment variables, never committed to Git.
3. **Ephemeral Filesystem Risk:** Default Render free-tier disks are ephemeral; SQLite databases and uploaded images require a persistent volume or migration to managed Postgres + object storage for production.
