@echo off
cd /d "%~dp0"
python -c "import fastapi,uvicorn,httpx" 2>nul
if errorlevel 1 python -m pip install -r api_requirements.txt
python start.py
pause
