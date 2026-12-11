@echo off
rem Starts the Uquna Overwatch helper in the tray (F9 = send a screenshot to Uquna).
start "" powershell.exe -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "%~dp0uquna-ow.ps1"
