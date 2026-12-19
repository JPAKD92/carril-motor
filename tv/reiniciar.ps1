# Cierra el control de Carril TV (si esta andando) y lo vuelve a arrancar oculto.
$tv = Split-Path -Parent $MyInvocation.MyCommand.Path
Get-CimInstance Win32_Process -Filter "Name='python.exe'" |
  Where-Object { $_.CommandLine -like '*carril_tv.py*' } |
  ForEach-Object { Stop-Process -Id $_.ProcessId -Force; Write-Host "Cerrado el control anterior ($($_.ProcessId))" }
Start-Sleep -Seconds 2
& (Join-Path $tv 'arrancar_ahora.ps1')
