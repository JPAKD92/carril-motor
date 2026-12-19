@echo off
rem Abre el control de la tele. Si el control no estaba andando, lo arranca (sin ventana).
cd /d "%~dp0"
wscript "%~dp0arrancar_oculto.vbs"
timeout /t 3 /nobreak >nul
start "" http://localhost:8095
