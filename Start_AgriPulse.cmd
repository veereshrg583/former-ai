@echo off
setlocal enabledelayedexpansion
cd /d "%~dp0"
echo ==================================================
echo   AgriPulse AI — Unified Local Startup
echo ==================================================

where python >nul 2>&1
if errorlevel 1 (
    echo [ERROR] Python is not installed or not in PATH.
    pause
    exit /b 1
)

where node >nul 2>&1
if errorlevel 1 (
    echo [ERROR] Node.js is not installed or not in PATH.
    pause
    exit /b 1
)

where npm.cmd >nul 2>&1
if errorlevel 1 (
    echo [ERROR] npm is not installed or not in PATH.
    pause
    exit /b 1
)

if not exist ".venv\Scripts\python.exe" (
    echo [INFO] Creating Python virtual environment in .venv...
    python -m venv .venv
    if errorlevel 1 (
        echo [ERROR] Failed to create Python virtual environment.
        pause
        exit /b 1
    )
)

set "VENV_PY=%~dp0.venv\Scripts\python.exe"
"%VENV_PY%" -c "import fastapi,uvicorn,httpx,dotenv,pydantic,numpy" >nul 2>&1
if errorlevel 1 (
    echo [INFO] Installing unified backend dependencies...
    "%VENV_PY%" -m pip install -r backend\api_requirements.txt
    if errorlevel 1 (
        echo [ERROR] Failed to install Python dependencies.
        pause
        exit /b 1
    )
)

if not exist "frontend\node_modules" (
    echo [INFO] Installing frontend npm dependencies...
    pushd frontend
    call npm.cmd install
    if errorlevel 1 (
        popd
        echo [ERROR] Failed to install frontend dependencies.
        pause
        exit /b 1
    )
    popd
)

echo [INFO] Starting Unified FastAPI Backend on http://127.0.0.1:8000 ...
start "AgriPulse Unified Backend" cmd /k "cd /d "%~dp0backend" && "%VENV_PY%" -m uvicorn main:app --host 127.0.0.1 --port 8000"

echo [INFO] Verifying backend health...
set "HEALTH_OK=0"
for /L %%i in (1,1,15) do (
    "%VENV_PY%" -c "import httpx,sys; r=httpx.get('http://127.0.0.1:8000/health',timeout=2); sys.exit(0 if r.status_code==200 else 1)" >nul 2>&1
    if not errorlevel 1 (
        set "HEALTH_OK=1"
        goto :health_done
    )
    timeout /t 1 /nobreak >nul
)

:health_done
if "!HEALTH_OK!"=="0" (
    echo [WARNING] Backend health check timed out; check the Backend terminal window for errors.
) else (
    echo [OK] Unified Backend is healthy on http://127.0.0.1:8000/docs
)

echo [INFO] Starting Frontend Dev Server on http://localhost:5173 ...
start "AgriPulse Frontend" cmd /k "cd /d "%~dp0frontend" && npm.cmd run dev -- --port 5173"

timeout /t 3 /nobreak >nul
start http://localhost:5173
echo [OK] AgriPulse AI launched!
pause
