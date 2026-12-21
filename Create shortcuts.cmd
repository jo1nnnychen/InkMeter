@echo off
setlocal
chcp 65001 >nul
"%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe" -NoLogo -NoProfile -NonInteractive -File "%~dp0wallpaper\shortcuts.ps1"
set "rc=%errorlevel%"
if not "%rc%"=="0" echo Could not create shortcuts. Check the extracted folder and script permissions.
if not defined INKMETER_NONINTERACTIVE pause
exit /b %rc%
