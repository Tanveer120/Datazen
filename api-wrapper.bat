@echo off
cd /d "%~dp0"
title DataZen API [8180]
color 0E
setlocal enabledelayedexpansion

echo.
echo  DataZen API auto-restart wrapper
echo  Press Ctrl+C to stop
echo.

:LOOP
echo  [%date% %time%] Starting API...
call npx tsx apps/api/src/server.ts
set "EXIT_CODE=%ERRORLEVEL%"

if !EXIT_CODE! equ 0 (
    echo  [%date% %time%] API exited cleanly. Restarting in 2s...
    timeout /t 2 /nobreak >nul
) else (
    echo  [%date% %time%] API exited with code !EXIT_CODE!. Restarting in 5s...
    timeout /t 5 /nobreak >nul
)

goto LOOP
