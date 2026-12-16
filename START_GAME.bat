@echo off
setlocal
chcp 65001 >nul
cd /d "%~dp0"

powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0start-game.ps1" %*
set "EXIT_CODE=%ERRORLEVEL%"

for %%A in (%*) do (
    if /i "%%~A"=="-NoBrowser" set "SKIP_PAUSE=1"
    if /i "%%~A"=="-CheckOnly" set "SKIP_PAUSE=1"
)
if not "%EXIT_CODE%"=="0" if not defined SKIP_PAUSE (
    echo.
    pause
)

exit /b %EXIT_CODE%
