# Carril TV se mudo a la suite (carril-motor.vercel.app/tv + Supabase) el 2026-12-19.
# Esto apaga la version vieja que corria en esta PC: la saca del inicio de Windows y cierra el control.
# Para volver atras: correr instalar_inicio.ps1 y despues arrancar_ahora.ps1.
$lnk = Join-Path ([Environment]::GetFolderPath('Startup')) 'Carril TV.lnk'
if (Test-Path $lnk) { Remove-Item $lnk -Force; Write-Host "Sacado del inicio de Windows: $lnk" }
else { Write-Host 'No estaba en el inicio de Windows.' }
Get-CimInstance Win32_Process -Filter "Name='python.exe'" |
  Where-Object { $_.CommandLine -like '*carril_tv.py*' } |
  ForEach-Object { Stop-Process -Id $_.ProcessId -Force; Write-Host "Control viejo cerrado ($($_.ProcessId))" }
