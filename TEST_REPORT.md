# AgriPulse AI — Test Report

| Test Suite / Check | Command | Expected | Actual | Result |
|---|---|---|---|---|
| Root ML API Tests | `python test_api.py` (`backend/`) | All endpoint assertions pass | `PASS` | **PASS** |
| AI & RAG Unit Tests | `python -m unittest tests/test_ai_backend.py` | 7/7 pass | 7/7 OK | **PASS** |
| Unified Integration Tests | `python -m unittest tests/test_unified_integration.py` | 5/5 pass | 5/5 OK | **PASS** |
| PS02 Comprehensive Tests | `python -m unittest tests/test_ps02_comprehensive.py` | 5/5 pass (CSV, units, volatility, storage, redistribution) | 5/5 OK | **PASS** |
| TypeScript Check | `npm.cmd run typecheck` (`frontend/`) | 0 errors | `TSC=0` | **PASS** |
| Production Build | `npm.cmd run build` (`frontend/`) | Clean Vite bundle | `dist/index.html` (4,695.05 kB) | **PASS** |
| Live Browser Automation | Chrome DevTools MCP | Interactive UI & console check | Blocked (`DevToolsActivePort` missing) | **BLOCKED (Env)** |
