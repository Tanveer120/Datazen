# DataZen - Start All Services
# Double-click this file or run: pwsh -File start.ps1

$ErrorActionPreference = "Continue"
$root = $PSScriptRoot

Write-Host ""
Write-Host "  ============================================" -ForegroundColor Green
Write-Host "   DataZen - Starting all services..." -ForegroundColor Green
Write-Host "  ============================================" -ForegroundColor Green
Write-Host ""

# Check Node
try {
    $nodeVer = & node --version 2>$null
    Write-Host "  [OK] Node.js $nodeVer" -ForegroundColor Green
} catch {
    Write-Host "  [ERROR] Node.js not found. Install Node.js 22+" -ForegroundColor Red
    Read-Host "  Press Enter to exit"
    exit 1
}

# Check Oracle
$listener = netstat -an | Select-String ":1521.*LISTENING"
if ($listener) {
    Write-Host "  [OK] Oracle listener running on port 1521" -ForegroundColor Green
} else {
    Write-Host "  [WARN] Oracle listener not detected on port 1521" -ForegroundColor Yellow
}

# Run migrations
Write-Host ""
Write-Host "  [MIGRATE] Running database migrations..." -ForegroundColor Cyan
Push-Location $root
& npx tsx database/migrate.ts 2>$null
Pop-Location

# Bootstrap admin
Write-Host "  [ADMIN] Ensuring admin user exists..." -ForegroundColor Cyan
Push-Location $root
& npx tsx scripts/bootstrap-admin.ts 2>$null
Pop-Location

# Start API
Write-Host ""
Write-Host "  [API] Starting on port 8180..." -ForegroundColor Cyan
if ($env:NODE_ENV -eq "production") {
    $apiProc = Start-Process -FilePath "node" `
        -ArgumentList "--max-http-header-size=2097152","apps\api\dist\server.js" `
        -WorkingDirectory $root `
        -PassThru `
        -WindowStyle Normal
} else {
    $apiProc = Start-Process -FilePath "node" `
        -ArgumentList "$root\node_modules\tsx\dist\cli.mjs","apps\api\src\server.ts" `
        -WorkingDirectory $root `
        -PassThru `
        -WindowStyle Normal
}

Start-Sleep -Seconds 8

# Verify API
try {
    $health = Invoke-WebRequest -Uri "http://localhost:8180/health" -UseBasicParsing -TimeoutSec 5
    $h = $health.Content | ConvertFrom-Json
    Write-Host "  [OK] API running - Oracle: $($h.oracle.status), Memory: $($h.memory.rssMB)MB" -ForegroundColor Green
} catch {
    Write-Host "  [WARN] API may still be starting..." -ForegroundColor Yellow
}

# Start Frontend
Write-Host ""
Write-Host "  [WEB] Starting Vite dev server on port 5173..." -ForegroundColor Cyan
$webProc = Start-Process -FilePath "node" `
    -ArgumentList "$root\apps\web\node_modules\vite\bin\vite.js" `
    -WorkingDirectory "$root\apps\web" `
    -PassThru `
    -WindowStyle Normal

Start-Sleep -Seconds 5

# Verify Frontend
try {
    $vite = Invoke-WebRequest -Uri "http://localhost:5173" -UseBasicParsing -TimeoutSec 5
    Write-Host "  [OK] Frontend running" -ForegroundColor Green
} catch {
    Write-Host "  [WARN] Frontend may still be starting..." -ForegroundColor Yellow
}

# Open browser
Start-Process "http://localhost:5173"

Write-Host ""
Write-Host "  ============================================" -ForegroundColor Green
Write-Host "   DataZen is running!" -ForegroundColor Green
Write-Host "  ============================================" -ForegroundColor Green
Write-Host ""
Write-Host "   Frontend:  http://localhost:5173" -ForegroundColor White
Write-Host "   API:       http://localhost:8180" -ForegroundColor White
Write-Host "   Health:    http://localhost:8180/health" -ForegroundColor White
Write-Host ""
Write-Host "  ============================================" -ForegroundColor Green
Write-Host ""

Read-Host "  Press Enter to stop all services"

# Cleanup
Write-Host ""
Write-Host "  Stopping services..." -ForegroundColor Cyan
try { Stop-Process -Id $apiProc.Id -Force -ErrorAction SilentlyContinue } catch {}
try { Stop-Process -Id $webProc.Id -Force -ErrorAction SilentlyContinue } catch {}
# Kill any orphaned node processes from our paths
Get-Process node -ErrorAction SilentlyContinue | Where-Object {
    try { $_.MainModule.FileName -like "*DataZen*" } catch { $false }
} | Stop-Process -Force -ErrorAction SilentlyContinue

Write-Host "  Done." -ForegroundColor Green
Start-Sleep -Seconds 2
