@echo off
setlocal
chcp 65001 >nul
"%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe" -NoLogo -NoProfile -ExecutionPolicy RemoteSigned -File "%~dp0manage.ps1" -Action uninstall
set "rc=%errorlevel%"
if not "%rc%"=="0" echo 卸载未完成。请先完整解压；若脚本被系统阻止，请核对来源和 ZIP 文件属性后重试。
if not defined INKMETER_NONINTERACTIVE pause
exit /b %rc%
