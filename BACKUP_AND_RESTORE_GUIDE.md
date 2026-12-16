# AgriPulse AI 2.0 — Backup and Restore Guide

## 1. What Must Be Backed Up

- `backend/data/agripulse_auth.db` (users, roles, sessions, recovery codes, admin roles)
- `backend/data/agripulse_marketplace.db` (listings, requests, matches, offers, chat, deals, inventory ledger, audit logs)
- `backend/data/live_mandi_history.db` (cached AGMARKNET government mandi records)
- `backend/data/marketplace_images/` (EXIF-stripped produce and chat attachments)

*(Never include `backend/.env` or API keys in shared/committed backups.)*

## 2. Creating a Safe Local Backup

```powershell
$ts = Get-Date -Format "yyyyMMdd-HHmmss"
$bak = "C:\Users\veere\Downloads\AgriPulse-Backups\backup-$ts"
New-Item -ItemType Directory -Force -Path "$bak\data" | Out-Null
Copy-Item "backend\data\*.db" "$bak\data\" -Force
if (Test-Path "backend\data\marketplace_images") {
  Copy-Item "backend\data\marketplace_images" "$bak\marketplace_images" -Recurse -Force
}
```

Verified Phase 12 backup location: `C:\Users\veere\Downloads\AgriPulse-Backups\pre-phase12-20261216-191154`.

## 3. Restoring From Backup

1. Stop the running backend (`python run.py`) so SQLite file locks are released.
2. Copy the `.db` files and `marketplace_images/` back into `backend/data/`, and remove stale `-wal`/`-shm` files if present.
3. Restart `python run.py` and verify `/health` and `/api/auth/session`.
