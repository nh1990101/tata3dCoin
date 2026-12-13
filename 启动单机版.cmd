@echo off
cd /d "%~dp0"
node tools\tata\preview.cjs --open
if errorlevel 1 pause
