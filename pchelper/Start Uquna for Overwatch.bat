@echo off
title Uquna for Overwatch
cd /d "%~dp0"
if not exist "%~dp0uquna-ow.ps1" goto missing
echo.
echo  Starting Uquna for Overwatch... (this takes about 15 seconds)
echo.
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0uquna-ow.ps1" -Check
if errorlevel 1 goto failed
exit /b

:missing
echo.
echo  The file uquna-ow.ps1 is not in this folder, so it can't start.
echo.
echo  Unzip the WHOLE zip first: right-click uquna-ow-helper.zip, choose "Extract All...",
echo  then open the new folder and double-click "Start Uquna for Overwatch" in there.
echo.
pause
exit /b

:failed
echo.
echo  Uquna for Overwatch could not start (see the message above).
echo  Take a screenshot of this window and send it to Claude.
echo.
pause
