@echo off
REM The Travel Agency - Windows start script
cd /d %~dp0
if not exist .venv (
  echo Creating virtual environment...
  python -m venv .venv
)
call .venv\Scripts\activate.bat
pip install -q -r requirements.txt
if not exist .env copy .env.example .env >nul
echo.
echo Opening http://localhost:5000 ...
start "" http://localhost:5000
python backend\app.py
pause
