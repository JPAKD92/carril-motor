@echo off
rem Cierra el control de la tele (la PC vuelve a poder suspenderse).
powershell -NoProfile -Command "Get-CimInstance Win32_Process -Filter \"Name='python.exe'\" | Where-Object { $_.CommandLine -like '*carril_tv.py*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force; 'Control cerrado.' }"
pause
