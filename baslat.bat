@echo off
cd /d "%~dp0"
echo Sunucu baslatiliyor... Kapatmak icin bu pencereyi kapat.
start "" "http://127.0.0.1:5173/web/"
node serve.mjs
pause
