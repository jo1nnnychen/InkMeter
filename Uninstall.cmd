@echo off
setlocal
chcp 65001 >nul
"%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe" -NoLogo -NoProfile -ExecutionPolicy RemoteSigned -File "%~dp0manage.ps1" -Action uninstall
set "rc=%errorlevel%"
if not "%rc%"=="0" echo Setup could not finish. Extract the complete ZIP and check script permissions.
if not defined INKMETER_NONINTERACTIVE pause
exit /b %rc%
