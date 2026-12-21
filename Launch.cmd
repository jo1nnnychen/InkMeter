@echo off
setlocal
start "" /b "%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe" -NoLogo -NoProfile -WindowStyle Hidden -File "%~dp0wallpaper\launch.ps1" -Smart
exit /b
