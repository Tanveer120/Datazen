@echo off
title DataZen Launcher
color 0A
setlocal enabledelayedexpansion

echo.
echo  ============================================
echo   DataZen - Internal Reporting Platform
echo  ============================================
echo.

:: Check Node.js
where node >nul 2>&1
if %errorlevel% neq 0 (
    echo  [ERROR] Node.js not found. Install Node.js 22+ from https://nodejs.org
    goto :DONE
)
for /f "tokens=*" %%i in ('node --version') do set NODE_VER=%%i
echo  [OK] Node.js %NODE_VER%

:: Check Oracle listener
netstat -an | findstr ":1521" | findstr "LISTENING" >nul 2>&1
if %errorlevel% neq 0 (
    echo  [WARN] Oracle listener not found on port 1521
    echo         Ensure Oracle XE is running before using reports.
    echo.
) else (
    echo  [OK] Oracle listener on port 1521
)

:: Run migrations
echo.
echo  [SETUP] Running migrations...
call npx tsx database/migrate.ts
if %errorlevel% neq 0 (
    echo  [WARN] Some migrations may have failed
)

:: Bootstrap admin
echo  [SETUP] Ensuring admin user...
call npx tsx scripts/bootstrap-admin.ts
echo.

:: Check if API port is free
set "API_STARTED=0"
netstat -an | findstr ":8180" | findstr "LISTENING" >nul 2>&1
if %errorlevel% equ 0 (
    echo  [WARN] Port 8180 already in use - skipping API start
) else (
    echo  [API] Starting on port 8180...
    if /i "%NODE_ENV%"=="production" (
        start "DataZen-API" /D "%~dp0" cmd /k "title DataZen API [8180] && color 0E && node --max-http-header-size=2097152 apps/api/dist/server.js && pause"
    ) else (
        start "DataZen-API" /D "%~dp0" cmd /k "title DataZen API [8180] && color 0E && npx tsx apps/api/src/server.ts && pause"
    )
    set "API_STARTED=1"
)

:: Wait for API
if "!API_STARTED!"=="1" (
    echo  Waiting for API to initialize...
    timeout /t 10 /nobreak >nul
)

:: Check if Web port is free
set "WEB_STARTED=0"
netstat -an | findstr ":5173" | findstr "LISTENING" >nul 2>&1
if %errorlevel% equ 0 (
    echo  [WARN] Port 5173 already in use - skipping Web start
) else (
    echo  [WEB] Starting on port 5173...
    start "DataZen-Web" /D "%~dp0\apps\web" cmd /k "title DataZen Web [5173] && color 0B && npm run dev && pause"
    set "WEB_STARTED=1"
)

:: Wait for Vite
if "!WEB_STARTED!"=="1" (
    echo  Waiting for Vite to initialize...
    timeout /t 6 /nobreak >nul
)

:: Open browser
echo.
start http://localhost:5173

echo.
echo  ============================================
echo   DataZen is running!
echo  ============================================
echo.
echo   Frontend:   http://localhost:5173
echo   API:        http://localhost:8180
echo   Health:     http://localhost:8180/health
echo.
echo   Two terminal windows should have opened:
echo     - DataZen API  (close to stop API)
echo     - DataZen Web  (close to stop frontend)
echo  ============================================

:DONE
echo.
pause
