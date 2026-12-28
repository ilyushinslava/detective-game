param(
    [switch]$ForceBuild,
    [switch]$NoBrowser,
    [switch]$CheckOnly,
    [ValidateRange(1,65535)][int]$Port = $(if ($env:PORT) { [int]$env:PORT } else { 1999 })
)

$ErrorActionPreference = "Stop"

[Console]::InputEncoding  = [System.Text.Encoding]::UTF8
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$OutputEncoding           = [System.Text.Encoding]::UTF8

try {
    $Host.UI.RawUI.WindowTitle = "Под подозрением (Under Inquiry) — Игровой сервер (порт $Port)"
} catch {}

Set-Location -LiteralPath $PSScriptRoot

Write-Host ""
Write-Host "==============================================================" -ForegroundColor DarkGray
Write-Host "  «ПОД ПОДОЗРЕНИЕМ» (UNDER INQUIRY) — АВТОНОМНЫЙ ЗАПУСК ИГРЫ (WINDOWS)" -ForegroundColor Cyan
Write-Host "==============================================================" -ForegroundColor DarkGray

# 1. Проверка установленного Node.js и зависимостей
if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
    Write-Host ""
    Write-Host "[ОШИБКА] Node.js не найден в системе (PATH)." -ForegroundColor Red
    Write-Host "Установите Node.js 24 LTS с https://nodejs.org/ и повторите запуск." -ForegroundColor Yellow
    exit 1
}

if (-not (Get-Command npm.cmd -ErrorAction SilentlyContinue)) {
    Write-Host ""
    Write-Host "[ОШИБКА] Пакетный менеджер npm не найден." -ForegroundColor Red
    exit 1
}

$nodeModulesDir = Join-Path $PSScriptRoot "node_modules"
if (-not (Test-Path -LiteralPath $nodeModulesDir)) {
    Write-Host ""
    Write-Host "[ОШИБКА] Папка зависимостей node_modules отсутствует." -ForegroundColor Red
    Write-Host "Перед первым запуском выполните установку пакетов командой: npm install" -ForegroundColor Yellow
    exit 1
}

function Test-LocalPortOpen {
    param([int]$TargetPort)
    $client = New-Object System.Net.Sockets.TcpClient
    try {
        $async = $client.BeginConnect("127.0.0.1", $TargetPort, $null, $null)
        if ($async.AsyncWaitHandle.WaitOne(350, $false) -and $client.Connected) {
            $client.EndConnect($async)
            return $true
        }
        return $false
    } catch {
        return $false
    } finally {
        $client.Close()
    }
}

function Test-DistNeedsRebuild {
    param([string]$RootDir, [bool]$Force)

    if ($Force) {
        return @{ Rebuild = $true; Reason = "запрошена принудительная пересборка (-ForceBuild)" }
    }

    $distDir      = Join-Path $RootDir "dist"
    $distIndex    = Join-Path $distDir "index.html"
    $distSw       = Join-Path $distDir "sw.js"
    $distManifest = Join-Path $distDir "manifest.webmanifest"
    if (-not (Test-Path -LiteralPath (Join-Path $distDir "standalone.txt"))) {
        return @{ Rebuild = $true; Reason = "нужна локальная сборка для LAN" }
    }

    if (-not (Test-Path -LiteralPath $distIndex) -or
        -not (Test-Path -LiteralPath $distSw) -or
        -not (Test-Path -LiteralPath $distManifest)) {
        return @{ Rebuild = $true; Reason = "готовая сборка dist/ отсутствует или неполная" }
    }

    $buildTimeUtc = (Get-Item -LiteralPath $distIndex).LastWriteTimeUtc

    $configFiles = @(
        "index.html",
        "package.json",
        "vite.config.ts",
        "tailwind.config.js",
        "postcss.config.js",
        "tsconfig.json",
        "tsconfig.app.json",
        ".env",
        ".env.local",
        ".env.standalone",
        ".env.standalone.local"
    )

    foreach ($relFile in $configFiles) {
        $fullPath = Join-Path $RootDir $relFile
        if (Test-Path -LiteralPath $fullPath) {
            $item = Get-Item -LiteralPath $fullPath
            if ($item.LastWriteTimeUtc -gt $buildTimeUtc) {
                return @{ Rebuild = $true; Reason = "обновлён файл конфигурации $($item.Name)" }
            }
        }
    }

    foreach ($folder in @("src", "public")) {
        $dirPath = Join-Path $RootDir $folder
        if (-not (Test-Path -LiteralPath $dirPath)) { continue }

        $newerSource = Get-ChildItem -LiteralPath $dirPath -Recurse -File |
            Where-Object {
                $_.FullName -notmatch '[\\/]__tests__[\\/]' -and
                $_.Name -notmatch '\.test\.(ts|tsx|js|mjs)$' -and
                $_.LastWriteTimeUtc -gt $buildTimeUtc
            } |
            Select-Object -First 1

        if ($null -ne $newerSource) {
            $relativeName = $newerSource.FullName.Substring($RootDir.Length + 1)
            return @{ Rebuild = $true; Reason = "обновлён исходный файл $relativeName" }
        }
    }

    return @{ Rebuild = $false; Reason = "сборка dist/ актуальна" }
}

# 2. Проверка: возможно, игровой сервер уже запущен в другом окне
if (Test-LocalPortOpen -TargetPort $Port) {
    $health = $null
    try {
        $health = Invoke-RestMethod -Uri "http://127.0.0.1:$Port/health" -Method Get -TimeoutSec 2 -MaximumRedirection 0
    } catch {
        # Занятый порт без ответа игры обрабатывается ниже.
    }
    if ($health.service -eq "detective-game-standalone" -and $health.ok -eq $true -and $health.port -eq $Port) {
        if ($ForceBuild) {
            Write-Host "Перед -ForceBuild остановите игру на порту $Port через Ctrl+C." -ForegroundColor Yellow
            exit 1
        }
        Write-Host ""
        Write-Host "[ГОТОВО] Игровой сервер уже запущен на порту $Port!" -ForegroundColor Green
        Write-Host "  -> Этот ПК: http://localhost:$Port" -ForegroundColor White
        if ($health.lanHosts) {
            foreach ($lan in $health.lanHosts) {
                Write-Host "  -> ТВ и смартфоны-контроллеры (Wi-Fi / LAN): http://$lan" -ForegroundColor White
            }
        }
        if (-not $NoBrowser -and -not $CheckOnly) {
            Write-Host ""
            Write-Host "Открываем игру в браузере по умолчанию..." -ForegroundColor Cyan
            $browserHost = if ($health.lanHosts -and $health.lanHosts.Count -gt 0) { $health.lanHosts[0] } else { "localhost:$Port" }
            Start-Process "http://$browserHost" | Out-Null
        }
        exit 0
    }
    Write-Host "[ОШИБКА] Порт $Port занят. Игра не обнаружена. Выберите свободный порт, например START_GAME.bat -Port 21999." -ForegroundColor Red
    exit 1
}

# 3. Проверка наличия и свежести сборки dist/
$distStatus = Test-DistNeedsRebuild -RootDir $PSScriptRoot -Force ([bool]$ForceBuild)
if ($distStatus.Rebuild) {
    Write-Host ""
    Write-Host "[1/2] Подготовка клиента: $($distStatus.Reason)." -ForegroundColor Yellow
    Write-Host "      Выполняется локальная сборка (npm run build:standalone)..." -ForegroundColor Yellow
    & npm.cmd run build:standalone
    if ($LASTEXITCODE -ne 0) {
        Write-Host ""
        Write-Host "[ОШИБКА] Сборка клиента завершилась с ошибкой (код $LASTEXITCODE)." -ForegroundColor Red
        exit $LASTEXITCODE
    }
    Write-Host "[ОК] Сборка dist/ успешно обновлена." -ForegroundColor Green
} else {
    Write-Host "[1/2] Клиент игры готов ($($distStatus.Reason))." -ForegroundColor Green
}

if ($CheckOnly) {
    Write-Host "[ПРОВЕРКА] Режим -CheckOnly завершён успешно." -ForegroundColor Cyan
    exit 0
}

# 4. Запуск локального сервера и автооткрытие браузера
Write-Host "[2/2] Запуск игрового сервера server-standalone.mjs на порту $Port..." -ForegroundColor Cyan
$env:PORT = "$Port"

$nodeArgs = @("server-standalone.mjs")
if (-not $NoBrowser) {
    $nodeArgs += "--open"
}

& node @nodeArgs
exit $LASTEXITCODE
