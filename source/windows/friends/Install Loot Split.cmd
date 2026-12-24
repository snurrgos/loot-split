@echo off
title Loot Split
if not exist "%~dp0files\install.ps1" goto unpack
echo.
echo   LOOT SPLIT
echo   Fair loot for your party in Albion Online
echo.
echo   Installing. This takes a few seconds...
"%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -ExecutionPolicy Bypass -File "%~dp0files\install.ps1" -Friend %*
if not errorlevel 1 exit /b 0
echo.
echo It did not work. Take a picture of this window, and send it with the file install-log.txt
echo from the folder LootSplit in your user folder to whoever gave you Loot Split.
echo.
pause
exit /b 1

:unpack
echo Unpack the whole zip first: right-click it, choose "Extract All",
echo then start this file from the new folder.
echo.
pause
exit /b 1
