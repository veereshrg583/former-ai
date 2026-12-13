# AgriPulse AI — HACKIGNITE 1.0

> **“Predict the Market. Reduce the Loss. Maximize Farmer Revenue.”**

Agricultural market intelligence dashboard featuring a unified AgriPulse AI brand identity, Apple-style floating glassmorphism dock, cinematic hero, deterministic market analytics, and a draggable **AgriPulse Assistant** powered by **Google Gemini** and **RAG**.

## Windows VS Code Commands

### 1. Frontend (React + TypeScript + Vite)
```powershell
npm.cmd install
npm.cmd run dev
npm.cmd run typecheck
npm.cmd run build
```
- Dev server: `http://localhost:5173/`
- Offline single-file bundle: `dist\index.html`

### 2. Optional AI Backend (FastAPI + Google Gemini + RAG)
```powershell
cd backend
python -m pip install -r requirements.txt
copy .env.example .env
# Edit backend\.env and add your GEMINI_API_KEY
python -m uvicorn main:app --reload --port 8000
```

### 3. Run Backend Tests
```powershell
python -m unittest discover -s backend/tests -v
```
