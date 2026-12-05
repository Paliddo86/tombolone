@echo off
rem Wrapper per lanciare la build Windows con doppio click.
rem La logica sta in build-windows.ps1 (da eseguire su Windows, non su macOS).
powershell -ExecutionPolicy Bypass -File "%~dp0build-windows.ps1"
pause
