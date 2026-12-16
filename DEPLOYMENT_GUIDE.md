# AgriPulse AI 2.0 — Deployment Guide

## 1. Local Full-Stack Startup

```powershell
# Start both unified FastAPI backend (:8000) and Vite frontend (:5173)
python run.py
```

- Frontend URL: `http://localhost:5173`
- Backend API & OpenAPI Docs: `http://127.0.0.1:8000/docs`

## 2. Provisioning an Administrator (Local or Server Shell)

```powershell
$env:AGRIPULSE_ADMIN_PASSWORD = "<strong-password>"
python backend/provision_admin.py --username "<admin-username>" --name "Platform Admin" --role admin
```

## 3. Production Build Verification

```powershell
cd frontend
npm ci
npx tsc --noEmit
npm run build
npx vite preview --port 4173
```

## 4. Split Hosting Notes (Vercel Frontend + Render Backend)

- **Vercel (`frontend/`):** Build command `npm run build`, output directory `dist`. `frontend/vercel.json` rewrites `/api/:path*` to the backend origin.
- **Render (`backend/`):** Start command `uvicorn main:app --host 0.0.0.0 --port $PORT`. Mount persistent storage at `backend/data` if retaining SQLite, and set `ALLOWED_ORIGINS` to the exact Vercel production URL.
- **Environment Variables:** Copy `.env.example` / `backend/.env.example` (never commit `.env` files).
