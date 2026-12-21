@echo off
setlocal
chcp 65001 >nul
"%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe" -NoLogo -NoProfile -NonInteractive -File "%~dp0wallpaper\shortcuts.ps1" -Chinese
set "rc=%errorlevel%"
if not "%rc%"=="0" echo 未能创建快捷方式。请检查解压目录和脚本权限。
if not defined INKMETER_NONINTERACTIVE pause
exit /b %rc%
