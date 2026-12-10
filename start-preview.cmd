@echo off
cd /d "%~dp0"
node preview.cjs
if errorlevel 1 pause
